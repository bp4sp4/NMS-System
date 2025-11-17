import { supabase } from "./supabase";
import { logger } from "./logger";

export interface PageMaintenance {
  id: string;
  page_path: string;
  is_maintenance: boolean;
  message?: string;
  created_at: string;
  updated_at: string;
}

/**
 * 특정 페이지의 점검 모드 상태를 확인합니다
 * API 라우트를 통해 서버 측에서 처리
 */
export async function getPageMaintenanceStatus(
  pagePath: string
): Promise<{ isMaintenance: boolean; message?: string }> {
  try {
    const response = await fetch(
      `/api/maintenance?page_path=${encodeURIComponent(pagePath)}`
    );

    if (!response.ok) {
      return { isMaintenance: false };
    }

    const data = await response.json();
    return {
      isMaintenance: data.isMaintenance ?? false,
      message: data.message || "점검 중인 페이지입니다",
    };
  } catch (error) {
    logger.error("점검 모드 상태 확인 오류:", error);
    return { isMaintenance: false };
  }
}

/**
 * 모든 페이지의 점검 모드 상태를 가져옵니다 (어드민용)
 * API 라우트를 통해 서버 측에서 처리
 */
export async function getAllPageMaintenanceStatus(): Promise<
  PageMaintenance[]
> {
  try {
    const response = await fetch("/api/maintenance");

    if (!response.ok) {
      logger.error("점검 모드 목록 조회 오류:", response.statusText);
      return [];
    }

    const data = await response.json();
    return (data as PageMaintenance[]) || [];
  } catch (error) {
    logger.error("점검 모드 목록 조회 오류:", error);
    return [];
  }
}

/**
 * 페이지의 점검 모드를 설정합니다 (masteradmin용)
 * API 라우트를 통해 서버 측에서 처리
 */
export async function setPageMaintenance(
  pagePath: string,
  isMaintenance: boolean,
  message?: string,
  userId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await fetch("/api/maintenance", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        pagePath,
        isMaintenance,
        message: message || "점검 중인 페이지입니다",
        userId,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      return {
        success: false,
        error: data.error || "점검 모드 설정에 실패했습니다",
      };
    }

    return { success: true };
  } catch (error) {
    logger.error("점검 모드 설정 오류:", error);
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "알 수 없는 오류가 발생했습니다",
    };
  }
}

/**
 * 페이지 점검 모드를 삭제합니다 (어드민용)
 * API 라우트를 통해 서버 측에서 처리
 */
export async function deletePageMaintenance(
  pagePath: string,
  userId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const url = new URL("/api/maintenance", window.location.origin);
    url.searchParams.set("page_path", pagePath);
    if (userId) {
      url.searchParams.set("user_id", userId);
    }

    const response = await fetch(url.toString(), {
      method: "DELETE",
    });

    const data = await response.json();

    if (!response.ok) {
      return {
        success: false,
        error: data.error || "점검 모드 삭제에 실패했습니다",
      };
    }

    return { success: true };
  } catch (error) {
    logger.error("점검 모드 삭제 오류:", error);
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "알 수 없는 오류가 발생했습니다",
    };
  }
}

