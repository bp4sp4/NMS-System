"use client";

import { useState, useEffect, useRef } from "react";
import { X, Image, Palette, Upload, User, Users, Mail, Trash2, Search, Check } from "lucide-react";
import styles from "./BoardSetupModal.module.css";
import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";

interface Board {
  id: string;
  name: string;
  background_type: 'image' | 'color';
  background_value: string;
  type?: 'personal' | 'team';
}

interface BoardSetupModalProps {
  board: Board | null;
  onClose: () => void;
  onComplete: (data: { name: string; backgroundType: 'image' | 'color'; backgroundValue: string; type?: 'personal' | 'team'; memberEmails?: string[] }) => void;
  onUpdate: () => void;
  defaultType?: 'personal' | 'team';
}

const PRESET_IMAGES = [
  'https://images.unsplash.com/photo-1557683316-973673baf926?w=800',
  'https://images.unsplash.com/photo-1557682250-33bd709cbe85?w=800',
  'https://images.unsplash.com/photo-1557683311-eac922347aa1?w=800',
  'https://images.unsplash.com/photo-1557682224-5b8590cd9ec5?w=800',
];

const COLOR_PRESETS = [
  '#1e1e2e',
  '#2d2d44',
  '#3d3d5c',
  '#1e293b',
  '#0f172a',
  '#1a1a2e',
];

export default function BoardSetupModal({ board, onClose, onComplete, onUpdate, defaultType }: BoardSetupModalProps) {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(board?.name || '');
  const [backgroundType, setBackgroundType] = useState<'image' | 'color'>(board?.background_type || 'color');
  const [backgroundValue, setBackgroundValue] = useState(board?.background_value || '#1e1e2e');
  const [customColor, setCustomColor] = useState('#1e1e2e');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [boardType, setBoardType] = useState<'personal' | 'team'>(board?.type || defaultType || 'personal');
  const [members, setMembers] = useState<any[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [isInviting, setIsInviting] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [searchUsers, setSearchUsers] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [showUserList, setShowUserList] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [hasExistingPersonalBoard, setHasExistingPersonalBoard] = useState(false);
  const [hasMaxTeamBoards, setHasMaxTeamBoards] = useState(false);

  // 멤버 목록 로드
  const loadMembers = async (boardId?: string, boardType?: 'personal' | 'team') => {
    // boardId 파라미터가 있으면 사용, 없으면 board prop 사용
    const targetBoardId = boardId || board?.id;
    const targetBoardType = boardType || board?.type;
    
    // boardId가 없으면 로드하지 않음
    if (!targetBoardId) return;
    
    // 보드 타입이 team이 아니면 멤버 목록 로드하지 않음
    if (targetBoardType !== 'team') {
      setMembers([]);
      return;
    }
    
    try {
      const response = await fetch(`/api/todo/boards/members?board_id=${targetBoardId}`);
      if (response.ok) {
        const { members: membersData } = await response.json();
        setMembers(membersData || []);
      } else {
        // 404나 500 에러인 경우 빈 배열로 설정
        setMembers([]);
      }
    } catch (error) {
      logger.error('멤버 목록 로드 오류:', error);
      setMembers([]);
    }
  };

  useEffect(() => {
    if (board) {
      setName(board.name);
      setBackgroundType(board.background_type);
      setBackgroundValue(board.background_value);
      // board가 변경될 때만 boardType 업데이트 (사용자 선택을 덮어쓰지 않도록)
      if (board.type) {
        setBoardType(board.type);
      }
      if (board.background_type === 'color') {
        setCustomColor(board.background_value);
        setUploadedImage(null);
      } else if (board.background_type === 'image') {
        // background_value가 실제 이미지 URL인지 확인 (색상 값이 아닌지)
        const isImageUrl = board.background_value && 
          (board.background_value.startsWith('http://') || 
           board.background_value.startsWith('https://') || 
           board.background_value.startsWith('/')) &&
          !board.background_value.startsWith('#');
        
        if (isImageUrl && !PRESET_IMAGES.includes(board.background_value)) {
          setUploadedImage(board.background_value);
        } else {
          setUploadedImage(null);
        }
      }
      
      // 팀 보드인 경우 멤버 목록 로드 (보드가 실제로 저장된 경우에만)
      // 보드가 이미 생성되어 있고 타입이 team인 경우에만 로드
      if (board.type === 'team' && board.id) {
        // 보드가 실제로 DB에 존재하는지 확인하기 위해 로드 시도
        loadMembers().catch(() => {
          // 보드가 아직 생성되지 않았거나 오류가 발생한 경우 무시
          setMembers([]);
        });
      } else {
        // 개인 보드이거나 보드가 없는 경우 멤버 목록 초기화
        setMembers([]);
      }
    } else {
      // 새 보드 생성 시 기본값 설정 및 기존 개인 보드 확인
      // defaultType이 있으면 사용, 없으면 'personal'
      const initialType = defaultType || 'personal';
      setBoardType(initialType);
      if (initialType === 'personal') {
        checkExistingPersonalBoard();
      }
    }
  }, [board, defaultType]);

  // 기존 개인 보드 및 팀 보드 개수 확인
  const checkExistingPersonalBoard = async () => {
    try {
      const response = await fetch('/api/todo/boards');
      if (response.ok) {
        const { boards: existingBoards } = await response.json();
        const hasPersonal = existingBoards?.some((b: any) => b.type === 'personal');
        setHasExistingPersonalBoard(hasPersonal || false);
        
        // 팀 보드 개수 확인 (최대 3개)
        const teamBoards = existingBoards?.filter((b: any) => b.type === 'team') || [];
        setHasMaxTeamBoards(teamBoards.length >= 3);
      }
    } catch (error) {
      logger.error('보드 확인 오류:', error);
    }
  };

  // 사용자 검색
  const handleSearchUsers = async (search: string) => {
    if (!search.trim()) {
      setSearchUsers([]);
      setShowUserList(false);
      return;
    }

    try {
      setIsSearching(true);
      
      // 쿠키 설정
      if (user?.id) {
        document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
      }
      
      const response = await fetch(`/api/users?search=${encodeURIComponent(search)}`);
      if (response.ok) {
        const { users } = await response.json();
        // 현재 멤버 제외
        const memberIds = members.map(m => m.user_id || m.auth?.users?.id).filter(Boolean);
        const filteredUsers = (users || []).filter((u: any) => 
          u.id !== user?.id && !memberIds.includes(u.id)
        );
        setSearchUsers(filteredUsers);
        if (filteredUsers.length > 0) {
          setShowUserList(true);
        }
      }
    } catch (error) {
      logger.error('사용자 검색 오류:', error);
    } finally {
      setIsSearching(false);
    }
  };

  // 멤버 초대 (이메일 방식 - 하위 호환성)
  const handleInviteMemberByEmail = async () => {
    if (!board || !board.id) {
      alert('보드를 먼저 생성해주세요.');
      return;
    }
    
    if (!inviteEmail.trim()) return;
    
    // 보드 타입 체크 - 실제 저장된 board.type을 확인 (boardType은 UI 상태일 뿐)
    if (board.type !== 'team') {
      alert('팀 보드만 멤버를 초대할 수 있습니다. 보드 타입을 팀 보드로 변경한 후 &quot;저장&quot; 버튼을 클릭해주세요.');
      return;
    }
    
    try {
      setIsInviting(true);
      const response = await fetch('/api/todo/boards/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board_id: board.id,
          user_email: inviteEmail.trim(),
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '멤버 초대 실패');
      }

      setInviteEmail('');
      await loadMembers();
    } catch (error: any) {
      logger.error('멤버 초대 오류:', error);
      alert(error.message || '멤버 초대에 실패했습니다.');
    } finally {
      setIsInviting(false);
    }
  };

  // 멤버 초대 (사용자 선택 방식)
  const handleInviteSelectedUsers = async () => {
    if (!board || !board.id) {
      alert('보드를 먼저 생성해주세요.');
      return;
    }
    
    if (selectedUserIds.length === 0) return;
    
    // 보드 타입 체크 - 실제 저장된 board.type을 확인 (boardType은 UI 상태일 뿐)
    if (board.type !== 'team') {
      alert('팀 보드만 멤버를 초대할 수 있습니다. 보드 타입을 팀 보드로 변경한 후 &quot;저장&quot; 버튼을 클릭해주세요.');
      return;
    }

    try {
      setIsInviting(true);
      
      // 선택된 사용자들을 순차적으로 초대
      const results = await Promise.allSettled(
        selectedUserIds.map(async (userId) => {
          const user = searchUsers.find(u => u.id === userId);
          if (!user) return;
          
          const response = await fetch('/api/todo/boards/members', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              board_id: board.id,
              user_email: user.email,
            }),
          });

          if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || `멤버 초대 실패: ${user.name}`);
          }

          return response.json();
        })
      );

      // 결과 확인
      const errors = results
        .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
        .map(r => r.reason?.message || '알 수 없는 오류');

      if (errors.length > 0) {
        alert(`일부 멤버 초대에 실패했습니다:\n${errors.join('\n')}`);
      }

      // 성공한 경우
      const successCount = results.filter(r => r.status === 'fulfilled').length;
      if (successCount > 0) {
        setSelectedUserIds([]);
        setSearchTerm('');
        setSearchUsers([]);
        setShowUserList(false);
        await loadMembers();
      }
    } catch (error: any) {
      logger.error('멤버 초대 오류:', error);
      alert(error.message || '멤버 초대에 실패했습니다.');
    } finally {
      setIsInviting(false);
    }
  };

  // 사용자 선택 토글
  const handleUserToggle = (userId: string) => {
    setSelectedUserIds(prev =>
      prev.includes(userId)
        ? prev.filter(id => id !== userId)
        : [...prev, userId]
    );
  };

  // 멤버 제거
  const handleRemoveMember = async (memberId: string) => {
    if (!board || !board.id) return;
    if (!confirm('정말로 이 멤버를 제거하시겠습니까?')) return;

    try {
      const response = await fetch(`/api/todo/boards/members?board_id=${board.id}&member_id=${memberId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '멤버 제거 실패');
      }

      await loadMembers();
    } catch (error: any) {
      logger.error('멤버 제거 오류:', error);
      alert(error.message || '멤버 제거에 실패했습니다.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!name.trim()) {
      alert('보드 이름을 입력해주세요.');
      return;
    }

    // backgroundType과 backgroundValue가 일치하는지 검증
    let finalBackgroundValue = backgroundValue;
    if (backgroundType === 'image') {
      // 이미지 타입인데 색상 값이면 첫 번째 프리셋으로 설정
      if (backgroundValue.startsWith('#')) {
        finalBackgroundValue = PRESET_IMAGES[0];
      }
    } else if (backgroundType === 'color') {
      // 색상 타입인데 이미지 URL이면 기본 색상으로 설정
      if (backgroundValue && !backgroundValue.startsWith('#')) {
        finalBackgroundValue = customColor || '#1e1e2e';
      }
    }

    if (board) {
      // 업데이트 (타입도 변경 가능)
      try {
        const response = await fetch('/api/todo/board', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: board.id,
            name,
            background_type: backgroundType,
            background_value: finalBackgroundValue,
            type: boardType, // 보드 타입 변경 가능
          }),
        });

        if (!response.ok) throw new Error('보드 업데이트 실패');
        
        const { board: updatedBoard } = await response.json();
        
        // 보드 타입 업데이트
        setBoardType(updatedBoard.type || 'personal');
        
        // 팀 보드로 변경된 경우 멤버 섹션 자동 표시 및 멤버 목록 로드
        if (updatedBoard.type === 'team') {
          setShowMembers(true);
          if (updatedBoard.id) {
            // updatedBoard를 직접 사용하여 멤버 목록 로드
            // 보드 업데이트 후 약간의 딜레이를 주어 DB에 반영된 후 로드
            setTimeout(() => {
              loadMembers(updatedBoard.id, updatedBoard.type).catch(() => {
                // 오류 발생 시 무시 (보드가 아직 완전히 업데이트되지 않았을 수 있음)
                setMembers([]);
              });
            }, 300);
          }
        } else {
          // 개인 보드로 변경된 경우 멤버 목록 초기화
          setMembers([]);
        }
        
        // 부모 컴포넌트에 업데이트 알림 (보드 정보 새로고침)
        onUpdate();
        // 모달은 닫지 않고 유지 (멤버 초대 가능하도록)
      } catch (error) {
        console.error('보드 업데이트 오류:', error);
        alert('보드 업데이트에 실패했습니다.');
      }
    } else {
      // 생성 - 항상 새로운 빈 보드 생성
      // 개인 보드인 경우 기존 개인 보드가 있는지 확인
      if (boardType === 'personal') {
        try {
          const checkResponse = await fetch('/api/todo/boards');
          if (checkResponse.ok) {
            const { boards: existingBoards } = await checkResponse.json();
            const hasPersonalBoard = existingBoards?.some((b: any) => b.type === 'personal');
            
            if (hasPersonalBoard) {
              alert('개인 보드는 하나만 가질 수 있습니다. 기존 개인 보드를 삭제하거나 팀 보드를 생성해주세요.');
              return;
            }
          }
        } catch (error) {
          logger.error('보드 확인 오류:', error);
        }
      }
      
      // 팀 보드인 경우 최대 3개 제한 확인
      if (boardType === 'team') {
        try {
          const checkResponse = await fetch('/api/todo/boards');
          if (checkResponse.ok) {
            const { boards: existingBoards } = await checkResponse.json();
            const teamBoards = existingBoards?.filter((b: any) => b.type === 'team') || [];
            
            if (teamBoards.length >= 3) {
              alert('팀 보드는 최대 3개까지 생성할 수 있습니다. 기존 팀 보드를 삭제한 후 다시 시도해주세요.');
              return;
            }
          }
        } catch (error) {
          logger.error('보드 확인 오류:', error);
        }
      }
      
      // 팀 보드이고 선택된 멤버가 있으면 이메일 수집
      const memberEmails: string[] = [];
      if (boardType === 'team' && selectedUserIds.length > 0) {
        selectedUserIds.forEach(userId => {
          const user = searchUsers.find(u => u.id === userId);
          if (user && user.email) {
            memberEmails.push(user.email);
          }
        });
      }
      
      onComplete({
        name: name.trim(),
        backgroundType,
        backgroundValue: finalBackgroundValue,
        type: boardType,
        memberEmails: memberEmails.length > 0 ? memberEmails : undefined,
      });
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>
            {board ? '보드 설정' : '보드 초기 설정'}
          </h2>
          <button className={styles.closeBtn} onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.formGroup}>
            <label className={styles.label}>보드 이름</label>
            <input
              type="text"
              className={styles.input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="예: 개인 업무, 프로젝트명 등"
              required
            />
          </div>

          {/* 보드 타입 선택 (항상 표시, 자유롭게 변경 가능) */}
          <div className={styles.formGroup}>
            <label className={styles.label}>보드 타입</label>
            <div className={styles.backgroundTypeSelector}>
              <button
                type="button"
                className={`${styles.typeBtn} ${boardType === 'personal' ? styles.active : ''} ${!board && hasExistingPersonalBoard ? styles.typeBtnDisabled : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  
                  // 새 보드 생성 시 기존 개인 보드가 있으면 경고
                  if (!board && hasExistingPersonalBoard) {
                    alert('개인 보드는 하나만 가질 수 있습니다. 기존 개인 보드를 삭제하거나 팀 보드를 생성해주세요.');
                    return;
                  }
                  
                  // 팀 보드에서 개인 보드로 변경 시 경고
                  if (board && board.type === 'team' && members.length > 1) {
                    if (!confirm('팀 보드에 멤버가 있습니다. 개인 보드로 변경하면 멤버 관리 기능이 비활성화되지만, 기존 멤버는 유지됩니다. 계속하시겠습니까?')) {
                      return;
                    }
                  }
                  setBoardType('personal');
                }}
                disabled={!board && hasExistingPersonalBoard}
                title={!board && hasExistingPersonalBoard ? '개인 보드는 하나만 가질 수 있습니다' : ''}
              >
                <User size={20} />
                <span>개인 보드</span>
                {!board && hasExistingPersonalBoard && (
                  <span className={styles.typeBtnBadge}>1개 제한</span>
                )}
              </button>
              <button
                type="button"
                className={`${styles.typeBtn} ${boardType === 'team' ? styles.active : ''} ${!board && hasMaxTeamBoards ? styles.typeBtnDisabled : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!board && hasMaxTeamBoards) {
                    alert('팀 보드는 최대 3개까지 생성할 수 있습니다. 기존 팀 보드를 삭제한 후 다시 시도해주세요.');
                    return;
                  }
                  setBoardType('team');
                }}
                disabled={!board && hasMaxTeamBoards}
                title={!board && hasMaxTeamBoards ? '팀 보드는 최대 3개까지 생성할 수 있습니다' : ''}
              >
                <Users size={20} />
                <span>팀 보드</span>
                {!board && hasMaxTeamBoards && (
                  <span className={styles.typeBtnBadge}>3개 제한</span>
                )}
              </button>
            </div>
            <p className={styles.helperText}>
              {boardType === 'personal' 
                ? '개인 보드는 본인만 사용할 수 있습니다.'
                : '팀 보드는 멤버를 초대하여 함께 사용할 수 있습니다.'}
            </p>
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label}>백그라운드 설정</label>
            <div className={styles.backgroundTypeSelector}>
              <button
                type="button"
                className={`${styles.typeBtn} ${backgroundType === 'image' ? styles.active : ''}`}
                onClick={() => {
                  setBackgroundType('image');
                  // 색상 값이면 첫 번째 프리셋 이미지로 초기화
                  if (backgroundValue.startsWith('#')) {
                    setBackgroundValue(PRESET_IMAGES[0]);
                    setUploadedImage(null);
                  }
                }}
              >
                <Image size={20} />
                <span>이미지</span>
              </button>
              <button
                type="button"
                className={`${styles.typeBtn} ${backgroundType === 'color' ? styles.active : ''}`}
                onClick={() => {
                  setBackgroundType('color');
                  // 이미지 URL이면 기본 색상으로 초기화
                  if (backgroundValue && !backgroundValue.startsWith('#')) {
                    setBackgroundValue('#1e1e2e');
                    setCustomColor('#1e1e2e');
                    setUploadedImage(null);
                  }
                }}
              >
                <Palette size={20} />
                <span>단색</span>
              </button>
            </div>

            {backgroundType === 'image' && (
              <div className={styles.imageSelector}>
                <div className={styles.uploadSection}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file || !user) return;

                      try {
                        setIsUploading(true);
                        const formData = new FormData();
                        formData.append('file', file);
                        formData.append('userId', user.id);
                        if (board?.id) {
                          formData.append('boardId', board.id);
                        }

                        const response = await fetch('/api/todo/upload-background', {
                          method: 'POST',
                          body: formData,
                        });

                        if (!response.ok) {
                          const errorData = await response.json();
                          throw new Error(errorData.error || '이미지 업로드 실패');
                        }

                        const { url } = await response.json();
                        setBackgroundValue(url);
                        setUploadedImage(url);
                        logger.log('배경 이미지 업로드 성공:', url);
                      } catch (error) {
                        logger.error('배경 이미지 업로드 오류:', error);
                        alert('이미지 업로드에 실패했습니다.');
                      } finally {
                        setIsUploading(false);
                        if (fileInputRef.current) {
                          fileInputRef.current.value = '';
                        }
                      }
                    }}
                  />
                  <button
                    type="button"
                    className={styles.uploadButton}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                  >
                    <Upload size={18} />
                    {isUploading ? '업로드 중...' : '이미지 업로드'}
                  </button>
                </div>
                <div className={styles.presetImages}>
                  {PRESET_IMAGES.map((url, index) => (
                    <div
                      key={index}
                      className={`${styles.imageOption} ${backgroundValue === url ? styles.selected : ''}`}
                      onClick={() => {
                        setBackgroundValue(url);
                        setUploadedImage(null);
                      }}
                    >
                      <img src={url} alt={`Preset ${index + 1}`} />
                    </div>
                  ))}
                  {uploadedImage && (
                    <div
                      key="uploaded"
                      className={`${styles.imageOption} ${backgroundValue === uploadedImage ? styles.selected : ''}`}
                      onClick={() => {
                        setBackgroundValue(uploadedImage);
                      }}
                    >
                      <img 
                        src={uploadedImage} 
                        alt="Uploaded" 
                        onError={(e) => {
                          logger.error('이미지 로드 실패:', uploadedImage);
                          console.error('이미지 URL:', uploadedImage);
                        }}
                        onLoad={() => {
                          logger.log('업로드된 이미지 로드 성공:', uploadedImage);
                        }}
                      />
                    </div>
                  )}
                  {!uploadedImage && backgroundValue && !PRESET_IMAGES.includes(backgroundValue) && 
                   (backgroundValue.startsWith('http://') || backgroundValue.startsWith('https://') || backgroundValue.startsWith('/')) &&
                   !backgroundValue.startsWith('#') && (
                    <div
                      key="custom"
                      className={`${styles.imageOption} ${backgroundValue === backgroundValue ? styles.selected : ''}`}
                      onClick={() => {
                        setBackgroundValue(backgroundValue);
                      }}
                    >
                      <img 
                        src={backgroundValue} 
                        alt="Custom background" 
                        onError={(e) => {
                          logger.error('이미지 로드 실패:', backgroundValue);
                          console.error('이미지 URL:', backgroundValue);
                          // 이미지 로드 실패 시 요소 숨기기
                          const target = e.target as HTMLImageElement;
                          if (target.parentElement) {
                            target.parentElement.style.display = 'none';
                          }
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {backgroundType === 'color' && (
              <div className={styles.colorSelector}>
                <div className={styles.colorPresets}>
                  {COLOR_PRESETS.map((color) => (
                    <div
                      key={color}
                      className={`${styles.colorOption} ${backgroundValue === color ? styles.selected : ''}`}
                      style={{ backgroundColor: color }}
                      onClick={() => {
                        setBackgroundValue(color);
                        setCustomColor(color);
                      }}
                    />
                  ))}
                </div>

                <div className={styles.customColor}>
                  <label className={styles.label}>커스텀 색상</label>
                  <div className={styles.colorInputWrapper}>
                    <input
                      type="color"
                      value={customColor}
                      onChange={(e) => {
                        setCustomColor(e.target.value);
                        setBackgroundValue(e.target.value);
                      }}
                      className={styles.colorInput}
                    />
                    <input
                      type="text"
                      value={customColor}
                      onChange={(e) => {
                        setCustomColor(e.target.value);
                        setBackgroundValue(e.target.value);
                      }}
                      className={styles.colorTextInput}
                      placeholder="#000000"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 멤버 관리 (팀 보드인 경우) */}
          {boardType === 'team' && (
            <div className={styles.formGroup}>
              <div className={styles.sectionHeader}>
                <label className={styles.label}>멤버 관리</label>
              </div>
              
              <div className={styles.membersSection}>
                  {/* 보드 타입이 변경되었지만 아직 저장하지 않은 경우 안내 */}
                  {board && board.type !== 'team' && boardType === 'team' && (
                    <div className={styles.infoMessage}>
                      보드 타입을 팀 보드로 변경하려면 먼저 &quot;저장&quot; 버튼을 클릭해주세요.
                    </div>
                  )}
                  {/* 멤버 초대 - 사용자 검색 및 선택 */}
                  <div className={styles.inviteSection}>
                    <div className={styles.searchSection}>
                      <div className={styles.searchInputWrapper}>
                        <Search size={18} className={styles.searchIcon} />
                        <input
                          type="text"
                          className={styles.searchInput}
                          placeholder="이름 또는 이메일로 검색..."
                          value={searchTerm}
                          onChange={(e) => {
                            const value = e.target.value;
                            setSearchTerm(value);
                            handleSearchUsers(value);
                          }}
                          onFocus={() => {
                            if (searchTerm && searchUsers.length > 0) {
                              setShowUserList(true);
                            }
                          }}
                          onBlur={() => {
                            // 약간의 딜레이를 주어 클릭 이벤트가 먼저 처리되도록
                            setTimeout(() => {
                              setShowUserList(false);
                            }, 200);
                          }}
                        />
                        {isSearching && (
                          <div className={styles.searchLoading}>검색 중...</div>
                        )}
                      </div>
                      
                      {/* 검색 결과 리스트 */}
                      {showUserList && searchUsers.length > 0 && (
                        <div className={styles.userList}>
                          {searchUsers.map((user) => {
                            const isSelected = selectedUserIds.includes(user.id);
                            return (
                              <div
                                key={user.id}
                                className={`${styles.userItem} ${isSelected ? styles.userItemSelected : ''}`}
                                onMouseDown={(e) => e.preventDefault()} // blur 이벤트 방지
                                onClick={() => handleUserToggle(user.id)}
                              >
                                <div className={styles.userCheckbox}>
                                  {isSelected && <Check size={14} />}
                                </div>
                                <div className={styles.userAvatar}>
                                  {(user.name || user.email || 'U').charAt(0).toUpperCase()}
                                </div>
                                <div className={styles.userInfo}>
                                  <div className={styles.userName}>{user.name || '이름 없음'}</div>
                                  <div className={styles.userEmail}>{user.email}</div>
                                  {user.branch && (
                                    <div className={styles.userBranch}>{user.branch}</div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      
                      {showUserList && searchTerm && searchUsers.length === 0 && !isSearching && (
                        <div className={styles.noUsersFound}>
                          검색 결과가 없습니다.
                        </div>
                      )}
                      
                      {/* 선택된 사용자 초대 버튼 */}
                      {selectedUserIds.length > 0 && (
                        <div className={styles.inviteSelectedSection}>
                          <div className={styles.selectedCount}>
                            {selectedUserIds.length}명 선택됨
                          </div>
                          {board && board.id ? (
                            <button
                              type="button"
                              className={styles.inviteSelectedBtn}
                              onClick={handleInviteSelectedUsers}
                              disabled={isInviting || (board.type !== 'team' && boardType === 'team')}
                              title={
                                (board.type !== 'team' && boardType === 'team')
                                  ? '보드 타입을 저장한 후 멤버를 초대할 수 있습니다'
                                  : ''
                              }
                            >
                              {isInviting ? '초대 중...' : `${selectedUserIds.length}명 초대`}
                            </button>
                          ) : (
                            <div className={styles.infoMessage} style={{ color: '#3b82f6', background: '#eff6ff', padding: '0.5rem', borderRadius: '0.375rem', fontSize: '0.875rem' }}>
                              보드 생성 시 자동으로 초대됩니다
                            </div>
                          )}
                        </div>
                      )}
                      
                      {board && board.type !== 'team' && boardType === 'team' && (
                        <div className={styles.infoMessage}>
                          보드 타입을 팀 보드로 변경하려면 먼저 &quot;저장&quot; 버튼을 클릭해주세요.
                        </div>
                      )}
                    </div>
                    
                    {/* 이메일 직접 입력 (하위 호환성) - 보드 생성 후에만 표시 */}
                    {board && board.id && (
                      <div className={styles.emailInviteSection}>
                        <div className={styles.emailInviteLabel}>또는 이메일로 직접 초대</div>
                        <div className={styles.inviteInputWrapper}>
                          <Mail size={18} className={styles.inviteIcon} />
                          <input
                            type="email"
                            className={styles.inviteInput}
                            placeholder="이메일 주소 입력"
                            value={inviteEmail}
                            onChange={(e) => setInviteEmail(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !isInviting) {
                                handleInviteMemberByEmail();
                              }
                            }}
                          />
                          <button
                            type="button"
                            className={styles.inviteBtn}
                            onClick={handleInviteMemberByEmail}
                            disabled={
                              isInviting || 
                              !inviteEmail.trim() || 
                              (board.type !== 'team' && boardType === 'team')
                            }
                            title={
                              (board.type !== 'team' && boardType === 'team')
                                ? '보드 타입을 저장한 후 멤버를 초대할 수 있습니다'
                                : ''
                            }
                          >
                            {isInviting ? '초대 중...' : '초대'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 멤버 목록 */}
                  {board && board.id && (
                    <div className={styles.membersList}>
                      {members.map((member) => {
                        const user = member.auth?.users || member;
                        const email = user.email || '';
                        const displayName = user.raw_user_meta_data?.name || email.split('@')[0] || '사용자';
                        const isOwner = member.role === 'owner';
                        
                        return (
                          <div key={member.id} className={styles.memberItem}>
                            <div className={styles.memberInfo}>
                              <div className={styles.memberAvatar}>
                                {displayName.charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <div className={styles.memberName}>{displayName}</div>
                                <div className={styles.memberEmail}>{email}</div>
                              </div>
                            </div>
                            <div className={styles.memberActions}>
                              {isOwner && (
                                <span className={styles.ownerBadge}>소유자</span>
                              )}
                              {!isOwner && (
                                <button
                                  type="button"
                                  className={styles.removeMemberBtn}
                                  onClick={() => handleRemoveMember(member.id)}
                                  title="멤버 제거"
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {members.length === 0 && (
                        <div className={styles.emptyMembers}>
                          <p>아직 멤버가 없습니다. 검색하여 멤버를 초대해보세요.</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
            </div>
          )}

          <div className={styles.actions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>
              취소
            </button>
            <button type="submit" className={styles.submitBtn}>
              {board ? '저장' : '생성하기'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}