"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthContext";
import { getPageMaintenanceStatus } from "@/lib/maintenance";
import MaintenanceBanner from "@/components/MaintenanceBanner";
import MaintenanceBlock from "@/components/MaintenanceBlock";
import Header from "@/components/Navigation";
import { ThemeWrapper } from "@/components/ThemeWrapper";

export function useMaintenanceCheck() {
  const pathname = usePathname();
  const { user, isLoading } = useAuth();
  const [maintenanceStatus, setMaintenanceStatus] = useState<{
    isMaintenance: boolean;
    message?: string;
  }>({ isMaintenance: false });
  const [checkingMaintenance, setCheckingMaintenance] = useState(true);

  useEffect(() => {
    let isMounted = true;
    
    const checkMaintenance = async () => {
      try {
        const status = await getPageMaintenanceStatus(pathname);
        if (isMounted) {
          setMaintenanceStatus(status);
        }
      } catch (error) {
        console.error("점검 모드 확인 오류:", error);
        if (isMounted) {
          setMaintenanceStatus({ isMaintenance: false });
        }
      } finally {
        if (isMounted) {
          setCheckingMaintenance(false);
        }
      }
    };

    if (pathname) {
      checkMaintenance();
    } else {
      setCheckingMaintenance(false);
    }

    return () => {
      isMounted = false;
    };
  }, [pathname]);

  const isMasterAdmin = useMemo(() => user?.is_super_admin === true, [user?.is_super_admin]);

  const MaintenanceGuard = useCallback(({ children }: { children: React.ReactNode }) => {
    // 초기 로딩 중일 때만 로딩 화면 표시 (점검 모드 체크 완료 후에는 표시하지 않음)
    if (checkingMaintenance && isLoading) {
      return (
        <ThemeWrapper>
          <div className="min-h-screen bg-white dark:bg-gray-900 flex items-center justify-center">
            <div className="text-center">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
              <p className="text-gray-600 dark:text-gray-300">로딩 중...</p>
            </div>
          </div>
        </ThemeWrapper>
      );
    }

    if (maintenanceStatus.isMaintenance && !isMasterAdmin) {
      return (
        <ThemeWrapper>
          <div className="min-h-screen bg-white dark:bg-gray-900">
            <Header />
            <MaintenanceBlock message={maintenanceStatus.message} />
          </div>
        </ThemeWrapper>
      );
    }

    return (
      <>
        {maintenanceStatus.isMaintenance && isMasterAdmin && (
          <MaintenanceBanner message={maintenanceStatus.message} />
        )}
        {children}
      </>
    );
  }, [checkingMaintenance, isLoading, maintenanceStatus, isMasterAdmin]);

  return {
    maintenanceStatus,
    checkingMaintenance,
    isMasterAdmin,
    isLoading: isLoading || checkingMaintenance,
    MaintenanceGuard,
  };
}

