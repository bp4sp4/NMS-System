"use client";

import { useRef, useEffect, useState } from "react";
import styles from "./SignaturePad.module.css";

interface SignaturePadProps {
  onSignatureChange: (signatureData: string) => void;
  width?: number;
  height?: number;
  className?: string;
}

export default function SignaturePad({ 
  onSignatureChange, 
  width = 400, 
  height = 300,
  className = ""
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasSignature, setHasSignature] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 캔버스 설정
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const startDrawing = (e: MouseEvent | TouchEvent) => {
      setIsDrawing(true);
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const x = ((e as MouseEvent).clientX - rect.left || (e as TouchEvent).touches[0].clientX - rect.left) * scaleX;
      const y = ((e as MouseEvent).clientY - rect.top || (e as TouchEvent).touches[0].clientY - rect.top) * scaleY;
      
      ctx.beginPath();
      ctx.moveTo(x, y);
      
      // 첫 번째 점도 즉시 서명 데이터로 전송
      const signatureData = canvas.toDataURL('image/png');
      onSignatureChange(signatureData);
    };

    const draw = (e: MouseEvent | TouchEvent) => {
      if (!isDrawing) return;
      
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const x = ((e as MouseEvent).clientX - rect.left || (e as TouchEvent).touches[0].clientX - rect.left) * scaleX;
      const y = ((e as MouseEvent).clientY - rect.top || (e as TouchEvent).touches[0].clientY - rect.top) * scaleY;
      
      ctx.lineTo(x, y);
      ctx.stroke();
      
      // 실시간으로 서명 데이터 전송
      const signatureData = canvas.toDataURL('image/png');
      onSignatureChange(signatureData);
    };

    const stopDrawing = () => {
      if (isDrawing) {
        setIsDrawing(false);
        setHasSignature(true);
        const signatureData = canvas.toDataURL('image/png');
        onSignatureChange(signatureData);
      }
    };

    // 마우스 이벤트
    canvas.addEventListener('mousedown', startDrawing);
    canvas.addEventListener('mousemove', draw);
    canvas.addEventListener('mouseup', stopDrawing);
    canvas.addEventListener('mouseout', stopDrawing);

    // 터치 이벤트
    canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      startDrawing(e);
    });
    canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      draw(e);
    });
    canvas.addEventListener('touchend', (e) => {
      e.preventDefault();
      stopDrawing();
    });

    return () => {
      canvas.removeEventListener('mousedown', startDrawing);
      canvas.removeEventListener('mousemove', draw);
      canvas.removeEventListener('mouseup', stopDrawing);
      canvas.removeEventListener('mouseout', stopDrawing);
      canvas.removeEventListener('touchstart', startDrawing);
      canvas.removeEventListener('touchmove', draw);
      canvas.removeEventListener('touchend', stopDrawing);
    };
  }, [isDrawing, onSignatureChange]);

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
    onSignatureChange('');
  };

  return (
    <div className={`${styles.signatureContainer} ${className}`}>
      <div className={styles.signatureHeader}>
        <h4>서명</h4>
        <button 
          type="button" 
          onClick={clearSignature}
          className={styles.clearBtn}
          disabled={!hasSignature}
        >
          지우기
        </button>
      </div>
      <div className={styles.signaturePad}>
        <canvas
          ref={canvasRef}
          width={width}
          height={height}
          className={styles.canvas}
          style={{ width: '100%', height: 'auto' }}
        />
        {!hasSignature && (
          <div className={styles.placeholder}>
            여기에 서명해주세요
          </div>
        )}
      </div>
    </div>
  );
}
