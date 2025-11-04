"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { Home } from "lucide-react";
import Header from "@/components/Navigation";
import styles from "./ComingSoon.module.css";

interface ComingSoonProps {
  message?: string;
}

export default function ComingSoon({
  message = "서비스 준비중입니다",
}: ComingSoonProps) {
  const router = useRouter();

  return (
    <div className={styles.container}>
      
      <div className={styles.content}>
        <h1 className={styles.title}>{message}</h1>
        <button
          className={styles.homeButton}
          onClick={() => router.push("/")}
        >
          <Home size={20} />
          <span>메인으로 이동하기</span>
        </button>
      </div>
    </div>
  );
}