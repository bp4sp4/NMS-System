"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Header from "@/components/Navigation";
import { getCustomerEditLogs } from "@/lib/customerEditLog";
import {
  LayoutDashboard,
  Users,
  ShieldCheck,
  BadgePercent,
  GraduationCap,
  Target,
  FileStack,
  Megaphone,
  FileEdit,
  Activity,
  NotebookPen,
  ClipboardList,
  Settings,
  History,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface AdminLayoutProps {
  children: React.ReactNode;
}

export default function AdminLayout({ children }: AdminLayoutProps) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [newEditLogsCount, setNewEditLogsCount] = useState(0);

  // 사용자 정보가 로드된 후 권한 확인 (hooks 이전에 계산)
  // 장은혜 본부장은 어드민 접근 불가
  const isJangEunhye = user?.name === "장은혜";
  const isSuperAdmin = user?.is_super_admin === true && !isJangEunhye;
  const isAdmin = user?.is_admin === true && !isJangEunhye;
  const hasAdminAccess = (isAdmin || isSuperAdmin) && !isJangEunhye;

  type MenuItem = {
    name: string;
    href: string;
    description?: string;
    adminOnly?: boolean;
    icon: LucideIcon;
  };

  // useMemo는 early return 이전에 호출되어야 함
  const menuSections = useMemo<
    Array<{ title: string; items: MenuItem[] }>
  >(
    () => [
      {
        title: "요약",
        items: [
          {
            name: "대시보드",
            href: "/admin",
            description: "전체 현황 요약",
            adminOnly: false,
            icon: LayoutDashboard,
          },
        ],
      },
      {
        title: "고객 · 매출",
        items: [
          {
            name: "전체 고객 관리",
            href: "/admin/customers",
            description: "모든 지점 고객 조회",
            adminOnly: false,
            icon: NotebookPen,
          },
          {
            name: "수당 관리",
            href: "/admin/commissions",
            description: "수당 및 실적 정리",
            adminOnly: false,
            icon: BadgePercent,
          },
          {
            name: "실무교육 관리",
            href: "/admin/practical-education",
            description: "출석 현황 및 참가자 관리",
            adminOnly: false,
            icon: GraduationCap,
          },
          {
            name: "KPI 목표 관리",
            href: "/admin/kpi",
            description: "매출 목표 및 KPI 설정",
            adminOnly: false,
            icon: Target,
          },
          {
            name: "최근 고객 수정 내역",
            href: "/admin/customer-edit-logs",
            description: "고객 정보 수정 이력 조회",
            adminOnly: false,
            icon: History,
          },
        ],
      },
      {
        title: "리소스",
        items: [
          {
            name: "템플릿 관리",
            href: "/admin/templates",
            description: "계약서 템플릿 관리",
            adminOnly: false,
            icon: FileStack,
          },
          {
            name: "팝업 관리",
            href: "/admin/popups",
            description: "홈페이지 팝업 운영",
            adminOnly: false,
            icon: Megaphone,
          },
          {
            name: "양식 빌더",
            href: "/admin/form-builder",
            description: "전자결재 양식 생성 · 편집",
            adminOnly: true,
            icon: FileEdit,
          },
        ],
      },
      {
        title: "시스템",
        items: [
          {
            name: "전체 회원 관리",
            href: "/admin/users",
            description: "사용자 계정 관리",
            adminOnly: true,
            icon: Users,
          },
          {
            name: "권한 관리",
            href: "/admin/permissions",
            description: "데이터 접근 권한 설정",
            adminOnly: true,
            icon: ShieldCheck,
          },
          {
            name: "점검 모드 관리",
            href: "/admin/maintenance",
            description: "페이지 점검 모드 설정",
            adminOnly: false,
            icon: Settings,
          },
          {
            name: "전월처리 설정",
            href: "/admin/previous-month-settings",
            description: "전월처리 기능 설정",
            adminOnly: true,
            icon: Settings,
          },
          {
            name: "활동 로그",
            href: "/admin/activity-logs",
            description: "고객 데이터 변경 이력",
            adminOnly: false,
            icon: Activity,
          },
        ],
      },
    ],
    []
  );

  // 새 수정 내역 개수 확인
  useEffect(() => {
    if (user && hasAdminAccess) {
      const checkNewEditLogs = async () => {
        try {
          const lastViewedTime = localStorage.getItem('customer-edit-logs-last-viewed');
          const logs = await getCustomerEditLogs(undefined, 100);
          
          if (lastViewedTime) {
            const newCount = logs.filter(log => {
              if (!log.edited_at) return false;
              const logTime = new Date(log.edited_at).getTime();
              const lastViewed = new Date(lastViewedTime).getTime();
              return logTime > lastViewed;
            }).length;
            setNewEditLogsCount(newCount);
          } else {
            // 첫 방문 시 최근 30분 내 항목 개수
            const thirtyMinutesAgo = Date.now() - 30 * 60 * 1000;
            const newCount = logs.filter(log => {
              if (!log.edited_at) return false;
              const logTime = new Date(log.edited_at).getTime();
              return logTime > thirtyMinutesAgo;
            }).length;
            setNewEditLogsCount(newCount);
          }
        } catch (error) {
          logger.error("새 수정 내역 확인 오류:", error);
        }
      };

      checkNewEditLogs();
      
      // localStorage 변경 감지 (다른 탭에서 업데이트된 경우)
      const handleStorageChange = (e: StorageEvent) => {
        if (e.key === 'customer-edit-logs-last-viewed') {
          checkNewEditLogs();
        }
      };
      
      window.addEventListener('storage', handleStorageChange);
      
      // pathname이 customer-edit-logs 페이지로 변경되면 즉시 확인
      if (pathname === '/admin/customer-edit-logs') {
        checkNewEditLogs();
      }
      
      // 5초마다 확인 (localStorage 변경 감지용)
      const interval = setInterval(checkNewEditLogs, 5000);
      
      return () => {
        clearInterval(interval);
        window.removeEventListener('storage', handleStorageChange);
      };
    }
  }, [user, hasAdminAccess, pathname]);

  // 어드민 권한 체크
  useEffect(() => {
    logger.log("Admin Layout - isLoading:", isLoading);
    logger.log("Admin Layout - User:", user);
    logger.log("Admin Layout - user?.is_super_admin:", user?.is_super_admin);
    logger.log("Admin Layout - user?.is_admin:", user?.is_admin);
    logger.log("Admin Layout - user?.email:", user?.email);

    if (isLoading) {
      logger.log("Admin Layout - 로딩 중...");
      return;
    }

    if (!user) {
      logger.log("Admin Layout - 사용자 없음, 리다이렉트");
      router.push("/");
      return;
    }

    logger.log("Admin Layout - isAdmin:", isAdmin);
    logger.log("Admin Layout - isSuperAdmin:", isSuperAdmin);
    logger.log("Admin Layout - hasAdminAccess:", hasAdminAccess);

    if (!hasAdminAccess) {
      logger.log("Admin Layout - 어드민 권한 없음, 리다이렉트");
      router.push("/");
    } else {
      logger.log("Admin Layout - 어드민 권한 확인됨");
    }
  }, [user, isLoading, router, isAdmin, isSuperAdmin, hasAdminAccess]);

  if (isLoading) {
    logger.log("Admin Layout - 로딩 중...");
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">로딩 중...</p>
        </div>
      </div>
    );
  }

  logger.log("Admin Layout - 최종 권한 체크:", { user: !!user, isAdmin, isSuperAdmin, hasAdminAccess });

  if (!user || !hasAdminAccess) {
    logger.log("Admin Layout - 권한 없음 화면 표시");
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-500 text-6xl mb-4">🚫</div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">
            접근 권한이 없습니다
          </h1>
          <p className="text-gray-600">
            관리자만 접근할 수 있는 페이지입니다.
          </p>
        </div>
      </div>
    );
  }

  logger.log("Admin Layout - 어드민 페이지 렌더링 시작");

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <div className="flex">
        {/* 사이드바 */}
        <div
          className={`${
            sidebarOpen ? "translate-x-0" : "-translate-x-full"
          } fixed inset-y-0 left-0 z-50 w-72 bg-white/95 backdrop-blur transform transition-transform duration-300 ease-in-out border-r border-gray-200 lg:translate-x-0 lg:static lg:inset-0`}
        >
     

          <nav className="mt-6 px-4">
            <div className="space-y-6">
              {menuSections
                .map((section) => {
                  const visibleItems = section.items.filter(
                    (item) => !item.adminOnly || isSuperAdmin
                  );
                  if (visibleItems.length === 0) {
                    return null;
                  }

                  return (
                    <div key={section.title} className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 px-2">
                        {section.title}
                      </p>
                      <ul className="space-y-1.5">
                        {visibleItems.map((item) => {
                          // 대시보드는 정확히 "/admin"일 때만 활성 상태
                          // 다른 항목들은 해당 경로로 시작할 때 활성 상태
                          const isActive =
                            item.href === "/admin"
                              ? pathname === "/admin"
                              : pathname === item.href ||
                                pathname.startsWith(`${item.href}/`);
                          const ItemIcon = item.icon;

                          return (
                            <li key={item.href}>
                              <Link
                                href={item.href}
                                className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-colors text-sm ${
                                  isActive
                                    ? "bg-blue-50 text-blue-700 shadow-sm"
                                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                                }`}
                              >
                                <ItemIcon
                                  className={`h-4 w-4 ${
                                    isActive ? "text-blue-600" : "text-gray-400"
                                  }`}
                                />
                                <div className="flex flex-col flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-medium leading-5">
                                      {item.name}
                                    </span>
                                    {item.href === "/admin/customer-edit-logs" && newEditLogsCount > 0 && (
                                      <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse"></span>
                                    )}
                                  </div>
                                  {item.description && (
                                    <span className="text-[11px] text-gray-400 leading-4">
                                      {item.description}
                                    </span>
                                  )}
                                </div>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })
                .filter(Boolean)}
            </div>
          </nav>
        </div>

        {/* 오버레이 (모바일) */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-gray-600 bg-opacity-75 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* 메인 콘텐츠 */}
        <div className="flex-1 lg:ml-0">
          {/* 모바일 헤더 */}
          <div className="lg:hidden flex items-center justify-between h-16 px-4 bg-white border-b border-gray-200">
            <button
              onClick={() => setSidebarOpen(true)}
              className="p-2 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100"
            >
              <svg
                className="h-6 w-6"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 6h16M4 12h16M4 18h16"
                />
              </svg>
            </button>
            <h1 className="text-lg font-semibold text-gray-900">관리자 패널</h1>
            <div></div>
          </div>

          {/* 페이지 콘텐츠 */}
          <main className="flex-1">{children}</main>
        </div>
      </div>
    </div>
  );
}
