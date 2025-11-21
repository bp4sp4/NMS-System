"use client";

import { useAuth } from "./AuthContext";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { logger } from "@/lib/logger";

export default function InstitutionManagerGuard({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    const checkInstitutionManager = async () => {
      if (isLoading) {
        return;
      }

      if (!user?.id) {
        setIsChecking(false);
        return;
      }

      // 교육원 요청 페이지는 허용
      if (pathname === "/institution-requests" || pathname === "/auth/login") {
        setIsChecking(false);
        return;
      }

      try {
        const { data: userData } = await supabase
          .from("users")
          .select("is_institution_manager, name")
          .eq("id", user.id)
          .single();

        const baseManager = !!userData?.is_institution_manager;

        // institution_managers 테이블에서도 확인
        const { data: institutionData } = await supabase
          .from("institution_managers")
          .select("institution")
          .eq("user_id", user.id)
          .maybeSingle();

        const hasInstitutionEntry = !!institutionData?.institution;
        const resolvedManager = baseManager || hasInstitutionEntry;

        // 사용자 이름이 특정 기관명인 경우도 확인
        const institutionNames = ["서울사이버평생교육원", "올티칭", "서사평", "해밀", "이젠에듀"];
        const isInstitutionByName = userData?.name && institutionNames.includes(userData.name);

        if (resolvedManager || isInstitutionByName) {
          // 교육원 담당자는 교육원 요청 페이지만 접근 가능
          logger.log("교육원 담당자 접근 차단, 교육원 요청 페이지로 리다이렉트");
          router.replace("/institution-requests");
          return;
        }
      } catch (error) {
        logger.error("교육원 담당자 확인 오류:", error);
      }

      setIsChecking(false);
    };

    checkInstitutionManager();
  }, [user, isLoading, router, pathname]);

  if (isChecking || isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-300">페이지 이동 중...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

