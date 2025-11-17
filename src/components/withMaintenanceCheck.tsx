"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "./AuthContext";
import { getPageMaintenanceStatus } from "@/lib/maintenance";
import MaintenanceBanner from "./MaintenanceBanner";
import MaintenanceBlock from "./MaintenanceBlock";
import Header from "./Navigation";
import { ThemeWrapper } from "./ThemeWrapper";

interface WithMaintenanceCheckProps {
  children: React.ReactNode;
}

export function withMaintenanceCheck<P extends object>(
  Component: React.ComponentType<P>
) {
  return function WrappedComponent(props: P) {
    const pathname = usePathname();
    const { user, isLoading } = useAuth();
    const [maintenanceStatus, setMaintenanceStatus] = useState<{
      isMaintenance: boolean;
      message?: string;
    }>({ isMaintenance: false });
    const [checkingMaintenance, setCheckingMaintenance] = useState(true);

    useEffect(() => {
      const checkMaintenance = async () => {
        try {
          const status = await getPageMaintenanceStatus(pathname);
          setMaintenanceStatus(status);
        } catch (error) {
          console.error("점검 모드 확인 오류:", error);
        } finally {
          setCheckingMaintenance(false);
        }
      };

      if (pathname) {
        checkMaintenance();
      }
    }, [pathname]);

    const isMasterAdmin = user?.is_super_admin === true;

    if (checkingMaintenance || isLoading) {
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
        <Component {...props} />
      </>
    );
  };
}

