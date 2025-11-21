"use client";

import { useState } from "react";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/components/AuthContext";
import { supabase } from "@/lib/supabase";
import styles from "./page.module.css";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { signIn } = useAuth();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const result = await signIn(email, password);

      if (result.success) {
        // 로그인 성공 후 사용자 정보 확인
        logger.log("로그인 성공, 사용자 정보 확인 중");
        
        // 교육원 담당자인지 확인
        if (result.user?.id) {
          const { data: userData } = await supabase
            .from("users")
            .select("is_institution_manager, name")
            .eq("id", result.user.id)
            .single();
          
          const baseManager = !!userData?.is_institution_manager;

          // institution_managers 테이블에서도 확인
          const { data: institutionData } = await supabase
            .from("institution_managers")
            .select("institution")
            .eq("user_id", result.user.id)
            .maybeSingle();

          const hasInstitutionEntry = !!institutionData?.institution;
          const resolvedManager = baseManager || hasInstitutionEntry;

          // 사용자 이름이 특정 기관명인 경우도 확인
          const institutionNames = ["서울사이버평생교육원", "올티칭", "서사평", "해밀", "이젠에듀"];
          const isInstitutionByName = userData?.name && institutionNames.includes(userData.name);

          if (resolvedManager || isInstitutionByName) {
            // 교육원 담당자는 바로 교육원 요청 페이지로 이동
            logger.log("교육원 담당자 확인, 교육원 요청 페이지로 이동");
            router.push("/institution-requests");
            return;
          }
        }
        
        // 일반 사용자는 홈페이지로 이동
        logger.log("일반 사용자, 홈페이지로 이동");
        router.push("/");
      } else {
        setError(result.error || "이메일 또는 비밀번호가 올바르지 않습니다.");
      }
    } catch (error) {
      setError("로그인 중 오류가 발생했습니다.");
      logger.error("로그인 오류:", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      {/* Header */}
   

      <div className={styles.content}>
        {/* Main title */}
        <div className="flex justify-center">
          <img className="w-[271px] h-[40px] mb-6" src="/images/logo_white.png" alt="login_title" />
        </div> 

        {/* Login container */}
        <div className={styles.loginContainer}>
          <form className={styles.form} onSubmit={handleSubmit}>
            {/* Input fields */}
            <div className={styles.inputGroup}>
              <div className={styles.inputContainer}>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  className={styles.input}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <label 
                  htmlFor="email" 
                  className={`${styles.label} ${email ? styles.labelFloated : ''}`}
                >
                  이메일을 입력하세요
                </label>
                {/* Debug: {email ? 'has value' : 'no value'} */}
              </div>
              <div className={styles.inputContainer}>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  className={styles.input}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <label 
                  htmlFor="password" 
                  className={`${styles.label} ${password ? styles.labelFloated : ''}`}
                >
                  비밀번호
                </label>
              </div>
            </div>

            {/* Error Message */}
            {error && (
              <div className={`${styles.message} ${styles.errorMessage}`}>
                <div>
                  <h3 className={styles.errorText}>{error}</h3>
                </div>
              </div>
            )}

            {/* Login button */}
            <button
              type="submit"
              disabled={isLoading}
              className={styles.loginButton}
            >
              {isLoading ? "로그인 중..." : "로그인"}
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className={styles.footer}>
          <span className={styles.footerText}>
            로그인에 문제가 있으시면 관리자에게 문의하세요.
          </span>
        </div>
      </div>
    </div>
  );
}
