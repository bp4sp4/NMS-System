"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthContext";
import { getPageMaintenanceStatus } from "@/lib/maintenance";

export function useMaintenanceCheck() {
  const pathname = usePathname();
  const { user, isLoading: authLoading } = useAuth();
  const [maintenanceStatus, setMaintenanceStatus] = useState<{
    isMaintenance: boolean;
    message?: string;
  }>({ isMaintenance: false });
  const [checkingMaintenance, setCheckingMaintenance] = useState(true);

  useEffect(() => {
    const checkMaintenance = async () => {
      try {
        setCheckingMaintenance(true);
        const status = await getPageMaintenanceStatus(pathname);
        setMaintenanceStatus(status);
      } catch (error) {
        console.error("점검 모드 확인 오류:", error);
        setMaintenanceStatus({ isMaintenance: false });
      } finally {
        setCheckingMaintenance(false);
      }
    };

    if (!authLoading && pathname) {
      checkMaintenance();
    }
  }, [pathname, authLoading]);

  const isMasterAdmin = user?.is_super_admin === true;

  return {
    maintenanceStatus,
    checkingMaintenance,
    isMasterAdmin,
    isLoading: authLoading || checkingMaintenance,
  };
}

