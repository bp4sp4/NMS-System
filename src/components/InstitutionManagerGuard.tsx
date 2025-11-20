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
          .select("is_institution_manager")
          .eq("id", user.id)
          .single();

        if (userData?.is_institution_manager) {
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

