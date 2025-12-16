"use client";

import { useState, useEffect, useRef } from "react";
import { X, Image, Palette, Upload } from "lucide-react";
import styles from "./BoardSetupModal.module.css";
import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";

interface Board {
  id: string;
  name: string;
  background_type: 'image' | 'color';
  background_value: string;
}

interface BoardSetupModalProps {
  board: Board | null;
  onClose: () => void;
  onComplete: (data: { name: string; backgroundType: 'image' | 'color'; backgroundValue: string }) => void;
  onUpdate: () => void;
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

export default function BoardSetupModal({ board, onClose, onComplete, onUpdate }: BoardSetupModalProps) {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(board?.name || '');
  const [backgroundType, setBackgroundType] = useState<'image' | 'color'>(board?.background_type || 'color');
  const [backgroundValue, setBackgroundValue] = useState(board?.background_value || '#1e1e2e');
  const [customColor, setCustomColor] = useState('#1e1e2e');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);

  useEffect(() => {
    if (board) {
      setName(board.name);
      setBackgroundType(board.background_type);
      setBackgroundValue(board.background_value);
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
    }
  }, [board]);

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
      // 업데이트
      try {
        const response = await fetch('/api/todo/board', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: board.id,
            name,
            background_type: backgroundType,
            background_value: finalBackgroundValue,
          }),
        });

        if (!response.ok) throw new Error('보드 업데이트 실패');
        
        onUpdate();
        onClose();
      } catch (error) {
        console.error('보드 업데이트 오류:', error);
        alert('보드 업데이트에 실패했습니다.');
      }
    } else {
      // 생성
      onComplete({
        name: name.trim(),
        backgroundType,
        backgroundValue: finalBackgroundValue,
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

