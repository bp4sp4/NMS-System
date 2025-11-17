"use client";

import { AlertTriangle, X } from "lucide-react";
import { useState } from "react";
import styles from "./MaintenanceBanner.module.css";

interface MaintenanceBannerProps {
  message?: string;
}

export default function MaintenanceBanner({
  message = "점검 중인 페이지입니다",
}: MaintenanceBannerProps) {
  const [isVisible, setIsVisible] = useState(true);

  if (!isVisible) {
    return null;
  }

  return (
    <div className={styles.banner}>
      <div className={styles.content}>
        <AlertTriangle className={styles.icon} />
        <span className={styles.message}>{message}</span>
      </div>
      <button
        className={styles.closeButton}
        onClick={() => setIsVisible(false)}
        aria-label="닫기"
      >
        <X size={16} />
      </button>
    </div>
  );
}

