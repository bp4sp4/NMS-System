"use client";

import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import styles from "./MaintenanceBlock.module.css";

interface MaintenanceBlockProps {
  message?: string;
}

export default function MaintenanceBlock({
  message = "점검 중인 페이지입니다",
}: MaintenanceBlockProps) {
  return (
    <div className={styles.container}>
      <div className={styles.content}>
        <AlertTriangle className={styles.icon} />
        <h1 className={styles.title}>{message}</h1>
        <p className={styles.description}>
          페이지 점검 중입니다. 잠시 후 다시 시도해주세요.
        </p>
        <Link href="/" className={styles.homeLink}>
          홈으로 돌아가기
        </Link>
      </div>
    </div>
  );
}

