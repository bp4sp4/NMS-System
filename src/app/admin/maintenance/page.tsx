"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import {
  getAllPageMaintenanceStatus,
  setPageMaintenance,
  deletePageMaintenance,
  type PageMaintenance,
} from "@/lib/maintenance";
import { logger } from "@/lib/logger";
import { Settings, ToggleLeft, ToggleRight, Trash2 } from "lucide-react";
import styles from "./page.module.css";

// 헤더 메뉴별 페이지 목록
const MENU_SECTIONS = [
  {
    title: "홈",
    pages: [
      { path: "/", name: "홈" },
    ],
  },
  {
    title: "CRM",
    pages: [
      { path: "/sales", name: "매출등록" },
      { path: "/crm", name: "학생관리" },
      { path: "/prospect-register", name: "가망등록" },
      { path: "/attendance", name: "실무교육" },
      { path: "/sales-support", name: "매출지원" },
    ],
  },
  {
    title: "랭킹",
    pages: [
      { path: "/ranking", name: "순위" },
    ],
  },
  {
    title: "업무관리",
    pages: [
      { path: "/board", name: "게시판" },
      { path: "/meeting-rooms", name: "회의실 예약" },
      { path: "/meeting-minutes", name: "회의록" },
      { path: "/commission-guide", name: "수당 공지" },
    ],
  },
  {
    title: "전자결재",
    pages: [
      { path: "/approval", name: "결재관리" },
      { path: "/contracts", name: "전자계약" },
    ],
  },
  {
    title: "협업관리",
    pages: [
      { path: "/work-cooperation", name: "업무협조" },
      { path: "/sales-consultations", name: "상담게시판" },
    ],
  },
  {
    title: "시스템",
    pages: [
      { path: "/profile", name: "프로필" },
      { path: "/onboarding", name: "온보딩" },
      { path: "/institution-requests", name: "교육원 요청" },
      { path: "/auth/login", name: "로그인" },
    ],
  },
];

export default function MaintenancePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [maintenanceStatuses, setMaintenanceStatuses] = useState<
    PageMaintenance[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // 인증 확인 (masteradmin만 허용)
  useEffect(() => {
    if (isLoading) return;
    if (!user || !user.is_super_admin) {
      router.replace("/");
      return;
    }
  }, [user, isLoading, router]);

  // 데이터 로드
  useEffect(() => {
    if (user && user.is_super_admin) {
      loadMaintenanceStatuses();
    }
  }, [user]);

  const loadMaintenanceStatuses = async () => {
    try {
      setLoading(true);
      const statuses = await getAllPageMaintenanceStatus();
      setMaintenanceStatuses(statuses);
    } catch (error) {
      logger.error("점검 모드 상태 로드 오류:", error);
      setMessage({
        type: "error",
        text: "점검 모드 상태를 불러오는 중 오류가 발생했습니다.",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleToggleMaintenance = async (
    pagePath: string,
    currentStatus: boolean
  ) => {
    try {
      if (!user || !user.is_super_admin) {
        setMessage({
          type: "error",
          text: "masteradmin 권한이 필요합니다.",
        });
        setTimeout(() => setMessage(null), 3000);
        return;
      }

      const result = await setPageMaintenance(
        pagePath,
        !currentStatus,
        "점검 중인 페이지입니다",
        user.id
      );

      if (result.success) {
        setMessage({
          type: "success",
          text: `점검 모드가 ${!currentStatus ? "활성화" : "비활성화"}되었습니다.`,
        });
        await loadMaintenanceStatuses();
        setTimeout(() => setMessage(null), 3000);
      } else {
        setMessage({
          type: "error",
          text: result.error || "점검 모드 설정에 실패했습니다.",
        });
        setTimeout(() => setMessage(null), 3000);
      }
    } catch (error) {
      logger.error("점검 모드 토글 오류:", error);
      setMessage({
        type: "error",
        text: "점검 모드 설정 중 오류가 발생했습니다.",
      });
      setTimeout(() => setMessage(null), 3000);
    }
  };

  const handleDeleteMaintenance = async (pagePath: string) => {
    if (!confirm("정말로 이 페이지의 점검 모드를 삭제하시겠습니까?")) {
      return;
    }

    try {
      if (!user || !user.is_super_admin) {
        setMessage({
          type: "error",
          text: "masteradmin 권한이 필요합니다.",
        });
        setTimeout(() => setMessage(null), 3000);
        return;
      }

      const result = await deletePageMaintenance(pagePath, user.id);

      if (result.success) {
        setMessage({
          type: "success",
          text: "점검 모드가 삭제되었습니다.",
        });
        await loadMaintenanceStatuses();
        setTimeout(() => setMessage(null), 3000);
      } else {
        setMessage({
          type: "error",
          text: result.error || "점검 모드 삭제에 실패했습니다.",
        });
        setTimeout(() => setMessage(null), 3000);
      }
    } catch (error) {
      logger.error("점검 모드 삭제 오류:", error);
      setMessage({
        type: "error",
        text: "점검 모드 삭제 중 오류가 발생했습니다.",
      });
      setTimeout(() => setMessage(null), 3000);
    }
  };

  const getMaintenanceStatus = (pagePath: string): boolean => {
    const status = maintenanceStatuses.find(
      (s) => s.page_path === pagePath
    );
    return status?.is_maintenance ?? false;
  };

  if (isLoading || loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loadingContainer}>
          <div className={styles.spinner}></div>
          <p className={styles.loadingText}>로딩 중...</p>
        </div>
      </div>
    );
  }

  if (!user || !user.is_super_admin) {
    return null;
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerContent}>
          <Settings className={styles.headerIcon} />
          <div>
            <h1 className={styles.title}>페이지 점검 모드 관리</h1>
            <p className={styles.subtitle}>
              각 페이지의 점검 모드를 설정하여 일반 사용자의 접근을 제한할 수
              있습니다.
            </p>
          </div>
        </div>
      </div>

      {message && (
        <div
          className={`${styles.message} ${
            message.type === "success" ? styles.messageSuccess : styles.messageError
          }`}
        >
          {message.text}
        </div>
      )}

      <div className={styles.content}>
        {MENU_SECTIONS.map((section) => (
          <div key={section.title} className={styles.sectionContainer}>
            <h2 className={styles.sectionTitle}>{section.title}</h2>
            <div className={styles.tableContainer}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={styles.th}>페이지</th>
                    <th className={styles.th}>경로</th>
                    <th className={styles.th}>점검 모드</th>
                    <th className={styles.th}>작업</th>
                  </tr>
                </thead>
                <tbody>
                  {section.pages.map((page) => {
                    const isMaintenance = getMaintenanceStatus(page.path);
                    return (
                      <tr key={page.path} className={styles.tr}>
                        <td className={styles.td}>{page.name}</td>
                        <td className={styles.td}>
                          <code className={styles.code}>{page.path}</code>
                        </td>
                        <td className={styles.td}>
                          <button
                            onClick={() =>
                              handleToggleMaintenance(page.path, isMaintenance)
                            }
                            className={`${styles.toggleButton} ${
                              isMaintenance
                                ? styles.toggleButtonActive
                                : styles.toggleButtonInactive
                            }`}
                            title={
                              isMaintenance
                                ? "점검 모드 비활성화"
                                : "점검 모드 활성화"
                            }
                          >
                            {isMaintenance ? (
                              <>
                                <ToggleRight size={20} />
                                <span>활성화</span>
                              </>
                            ) : (
                              <>
                                <ToggleLeft size={20} />
                                <span>비활성화</span>
                              </>
                            )}
                          </button>
                        </td>
                        <td className={styles.td}>
                          {isMaintenance && (
                            <button
                              onClick={() => handleDeleteMaintenance(page.path)}
                              className={styles.deleteButton}
                              title="점검 모드 삭제"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}

        <div className={styles.infoBox}>
          <h3 className={styles.infoTitle}>점검 모드 동작 방식</h3>
          <ul className={styles.infoList}>
            <li>
              점검 모드가 활성화된 페이지는 일반 사용자에게 &ldquo;점검 중인
              페이지입니다&rdquo; 메시지가 표시됩니다.
            </li>
            <li>
              어드민은 점검 모드가 활성화된 페이지에도 접근할 수 있으며, 상단에
              경고 메시지가 표시됩니다.
            </li>
            <li>
              점검 모드를 비활성화하면 모든 사용자가 정상적으로 페이지에 접근할
              수 있습니다.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

