"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logger } from "@/lib/logger";
import { useAuth } from "./AuthContext";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { User, ChevronDown } from "lucide-react";
import styles from "./Navigation.module.css";
import { useTheme } from "./ThemeContext";

export default function Navigation() {
  const { user, signOut } = useAuth();
  const themeContext = useTheme();
  const isDark = themeContext?.theme === "dark";
  const pathname = usePathname();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);
  const [isWorkDropdownOpen, setIsWorkDropdownOpen] = useState(false);
  const [isApprovalDropdownOpen, setIsApprovalDropdownOpen] = useState(false);
  const [isCooperationDropdownOpen, setIsCooperationDropdownOpen] = useState(false);
  const [isSalesSupportDropdownOpen, setIsSalesSupportDropdownOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [isInstitutionManager, setIsInstitutionManager] = useState(false);
  const [isManagerOrTeamLeader, setIsManagerOrTeamLeader] = useState(false);
  const [userInstitution, setUserInstitution] = useState<string | null>(null);

  // 프리랜서 여부 확인
  const isFreelancer = user?.positions?.name === "프리랜서" || user?.position === "프리랜서";

  // 브랜드마케팅본부 여부 확인 (고객관리 메뉴 표시)
  // 모든 부서에서 고객관리 메뉴 표시
  const isBrandMarketing = user?.branch === "브랜드마케팅본부";

  // 원수사 지점 여부 확인 (송예영 등)
  const isWonsusaBranch = user?.branch === "원수사";

  // 한평생교육지점 여부 확인
  const isHanpyeongsaengBranch = user?.branch === "한평생교육지점";

  // 장은혜 본부장 계정 여부 확인 (어드민 메뉴 숨김)
  const isJangEunhye = user?.name === "장은혜";

  useEffect(() => {
    // 이미 클라이언트 사이드에서는 mounted가 true로 시작하므로 중복 설정 방지
    if (!mounted) {
    setMounted(true);
    }
    if (user) {
      // 교육원 담당자 여부 확인
      const checkInstitutionManagerStatus = async () => {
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

          if (resolvedManager) {
            const resolvedInstitution = institutionData?.institution || userData?.name || "";
            setUserInstitution(resolvedInstitution);
            setIsInstitutionManager(true);
          } else {
            // 사용자 이름이 특정 기관명인 경우도 확인
            const institutionNames = ["서울사이버평생교육원", "올티칭", "서사평", "해밀", "이젠에듀"];
            if (userData?.name && institutionNames.includes(userData.name)) {
              setUserInstitution(userData.name);
              setIsInstitutionManager(true);
            } else {
              setIsInstitutionManager(false);
              setUserInstitution(null);
            }
          }
        } catch (error) {
          logger.error("교육원 담당자 확인 오류:", error);
          setIsInstitutionManager(false);
          setUserInstitution(null);
        }
      };

      checkInstitutionManagerStatus();

      // 담당자/소속팀장 여부 확인 (customers 테이블에서 확인)
      const checkManagerOrTeamLeader = async () => {
        if (!user?.name) return;
        
        try {
          // customers 테이블에서 해당 사용자가 담당자나 소속팀장인 데이터 확인
          const { data: managerData } = await supabase
            .from("customers")
            .select("manager, team")
            .eq("manager", user.name)
            .limit(1);
          
          if (managerData && managerData.length > 0) {
            setIsManagerOrTeamLeader(true);
            return;
          }

          // 소속팀장 확인 (team 필드가 사용자 이름과 일치하는 경우)
          const { data: teamLeaderData } = await supabase
            .from("customers")
            .select("team")
            .eq("team", user.name)
            .limit(1);
          
          if (teamLeaderData && teamLeaderData.length > 0) {
            setIsManagerOrTeamLeader(true);
            return;
          }

          // institution_requests 테이블에서도 확인
          const { data: requestData } = await supabase
            .from("institution_requests")
            .select("matched_manager, matched_team_leader")
            .or(`matched_manager.eq.${user.name},matched_team_leader.eq.${user.name}`)
            .limit(1);
          
          if (requestData && requestData.length > 0) {
            setIsManagerOrTeamLeader(true);
            return;
          }

          setIsManagerOrTeamLeader(false);
        } catch (error) {
          logger.error("담당자/소속팀장 확인 오류:", error);
        }
      };

      checkManagerOrTeamLeader();

      // 관리자 권한 확인 (이메일 기반 또는 is_admin 컬럼 기반)
      const checkAdminStatus = async () => {
        // 장은혜 본부장은 어드민 메뉴 숨김
        if (user?.name === "장은혜") {
          setIsAdmin(false);
          setIsSuperAdmin(false);
          return;
        }

        // is_admin 컬럼 확인
        const isAdminByFlag = user.is_admin === true;
        const isSuperAdminByFlag = user.is_super_admin === true;

        // user_permissions 테이블에서도 확인
        let hasAdminPermission = false;
        try {
          const { data: permissionData, error: permissionError } = await supabase
            .from("user_permissions")
            .select("permission_type")
            .eq("user_id", user.id)
            .single();

          // 406 (Not Acceptable) 또는 PGRST116 (not found) 오류는 무시
          if (permissionError) {
            const status = (permissionError as any)?.status;
            if (permissionError.code !== 'PGRST116' && status !== 406) {
              console.error('권한 조회 오류:', permissionError);
            }
          }

          if (permissionData) {
            hasAdminPermission = 
              permissionData.permission_type === "master_admin" ||
              permissionData.permission_type === "branch_manager";
          }
        } catch (error: any) {
          // 406 오류는 RLS 정책 문제일 수 있으므로 무시
          if (error?.status !== 406 && error?.code !== 'PGRST116') {
            console.error('권한 조회 오류:', error);
          }
          // user_permissions 테이블에 데이터가 없어도 기존 로직 사용
        }

        setIsAdmin(isAdminByFlag || hasAdminPermission);
        setIsSuperAdmin(isSuperAdminByFlag || hasAdminPermission);
      };

      checkAdminStatus();

      // 사용자 아바타 가져오기
      const fetchUserAvatar = async () => {
        try {
          const { data, error } = await supabase
            .from("user_profiles")
            .select("avatar")
            .eq("user_id", user.id)
            .single();

          if (!error && data?.avatar) {
            setUserAvatar(data.avatar);
          }
        } catch (error) {
          logger.error("아바타 조회 오류:", error);
        }
      };

      fetchUserAvatar();
    } else {
      setIsAdmin(false);
      setIsSuperAdmin(false);
      setUserAvatar(null);
    }
  }, [user]);

  const handleLogout = async () => {
    try {
      await signOut();
    } catch (error) {
      logger.error("로그아웃 오류:", error);
    }
  };

  useEffect(() => {
    // mounted 체크 제거 - 즉시 이벤트 리스너 등록
    const handleClickOutside = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (!target.closest('[data-dropdown="customer"]')) {
        setIsCustomerDropdownOpen(false);
      }
      if (!target.closest('[data-dropdown="work"]')) {
        setIsWorkDropdownOpen(false);
      }
      if (!target.closest('[data-dropdown="approval"]')) {
        setIsApprovalDropdownOpen(false);
      }
      if (!target.closest('[data-dropdown="cooperation"]')) {
        setIsCooperationDropdownOpen(false);
      }
      if (!target.closest('[data-dropdown="sales-support"]')) {
        setIsSalesSupportDropdownOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, []); // mounted 의존성 제거

  // mounted가 false일 때도 기본 레이아웃은 렌더링하여 깜빡임 방지
  // 다만 사용자 관련 동적 내용은 조건부로 처리

  // 특정 기관 계정은 메뉴를 완전히 숨김
  const isRestrictedInstitution = userInstitution && ["서울사이버평생교육원", "올티칭", "서사평", "해밀", "이젠에듀"].includes(userInstitution);

  return (
    <header className="bg-white dark:bg-gray-800 shadow-sm border-b border-gray-200 dark:border-gray-700">
      <div className="max-w-full mx-auto px-4 sm:px-6 lg:px-8">
        <nav className="flex justify-between items-center h-16">
          <div className="flex items-center">
            <Link 
              href={isInstitutionManager ? "/institution-requests" : "/"} 
              className="flex-shrink-0 flex items-center text-decoration-none cursor-pointer transition-all duration-200 relative"
            >
              <div className="rounded-lg flex items-center justify-center mr-3">
                <img
                  src="/images/logo2.png"
                  alt="logo"
                  className="h-6"
                />
                <span
                  className="absolute top-[-5px] -right-[12px] text-[11px] text-gray-900 drop-shadow-sm"
                  style={{ fontFamily: '"pretendard", serif', fontStyle: "italic", fontWeight: 400 }}
                >
                  Beta
                </span>
              </div>
            </Link>
            {/* 특정 기관 계정은 메뉴 숨김 */}
            {!isRestrictedInstitution && (
            <div className="hidden md:flex ml-10 gap-1">
                  {isWonsusaBranch ? (
                    <div className="relative" data-dropdown="customer">
                  <button
                    className="inline-flex items-center px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md transition-all duration-200 border-none bg-none cursor-pointer gap-1"
                    onClick={() => {
                      setIsCustomerDropdownOpen(!isCustomerDropdownOpen);
                      setIsWorkDropdownOpen(false);
                      setIsApprovalDropdownOpen(false);
                      setIsCooperationDropdownOpen(false);
                    }}
                  >
                    CRM
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 ${
                        isCustomerDropdownOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {isCustomerDropdownOpen && (
                    <div className="absolute top-full left-0 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg min-w-32 z-50 mt-1">
                      <Link href="/sales" className="block px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-all duration-200 m-1">
                        매출등록
                      </Link>
                      <Link href="/crm" className="block px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-all duration-200 m-1">
                        학생관리
                      </Link>
                      <Link
                        href="/prospect-register"
                        className="block px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-all duration-200 m-1"
                      >
                        가망등록
                      </Link>
                    </div>
                  )}
                </div>
              ) : isHanpyeongsaengBranch ? (
                // 한평생교육지점 사용자는 학생관리만 표시
                <Link
                  href="/crm"
                  className={`inline-flex items-center px-4 py-2 border-b-2 border-transparent text-sm font-medium text-decoration-none transition-all duration-200 ${
                    pathname === "/crm" 
                      ? "border-blue-500 text-gray-900 dark:text-gray-100" 
                      : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md"
                  }`}
                >
                  학생관리
                </Link>
              ) : (
                <>
                  <Link
                    href="/"
                    className={`inline-flex items-center px-4 py-2 border-b-2 border-transparent text-sm font-medium text-decoration-none transition-all duration-200 ${
                      pathname === "/" 
                        ? "border-blue-500 text-gray-900 dark:text-gray-100" 
                        : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md"
                    }`}
                  >
                    홈
                  </Link>
                  {/* 고객관리 드롭다운 - 모든 부서 표시 */}
                  {
                    <div className="relative" data-dropdown="customer">
                      <button
                        className="inline-flex items-center px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md transition-all duration-200 border-none bg-none cursor-pointer gap-1"
                        onClick={() => {
                          setIsCustomerDropdownOpen(!isCustomerDropdownOpen);
                          setIsWorkDropdownOpen(false);
                          setIsApprovalDropdownOpen(false);
                          setIsCooperationDropdownOpen(false);
                        }}
                      >
                        CRM
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-200 ${
                            isCustomerDropdownOpen ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                      {isCustomerDropdownOpen && (
                        <div className="absolute top-full left-0 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg min-w-32 z-50 mt-1">
                          <Link href="/sales" className="block px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-all duration-200 m-1">
                            매출등록
                          </Link>
                          <Link href="/crm" className="block px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-all duration-200 m-1">
                            학생관리
                          </Link>
                          <Link
                            href="/prospect-register"
                            className="block px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-all duration-200 m-1"
                          >
                            가망등록
                          </Link>
                          <Link href="/attendance" className="block px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-all duration-200 m-1">
                            실무교육
                          </Link>
                        </div>
                      )}
                    </div>
                  }
                  <Link
                    href="/ranking"
                    className={`inline-flex items-center px-4 py-2 border-b-2 border-transparent text-sm font-medium text-decoration-none transition-all duration-200 ${
                      pathname === "/ranking" 
                        ? "border-blue-500 text-gray-900 dark:text-gray-100" 
                        : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md"
                    }`}
                  >
                    랭킹
                  </Link>
                  
                  {/* 업무관리 드롭다운 */}
                  <div className={styles.dropdownContainer} data-dropdown="work">
                    <button
                      className={`${styles.menuLink} ${styles.menuLinkInactive} ${styles.dropdownButton}`}
                      onClick={() => {
                        setIsWorkDropdownOpen(!isWorkDropdownOpen);
                        setIsCustomerDropdownOpen(false);
                        setIsApprovalDropdownOpen(false);
                        setIsCooperationDropdownOpen(false);
                      }}
                    >
                      업무관리
                      <ChevronDown
                        className={`${styles.dropdownIcon} ${
                          isWorkDropdownOpen ? styles.dropdownIconRotated : ""
                        }`}
                      />
                    </button>
                    {isWorkDropdownOpen && (
                      <div className={styles.dropdownMenu}>
                        <Link href="/todo" className={styles.dropdownItem}>
                          업무보드
                        </Link>
                        <Link href="/board" className={styles.dropdownItem}>
                          게시판
                        </Link>
                        <Link href="/meeting-rooms" className={styles.dropdownItem}>
                          회의실 예약
                        </Link>
                        {(isAdmin || isSuperAdmin) && (
                          <Link href="/commission-guide" className={styles.dropdownItem}>
                            수당 공지
                          </Link>
                        )}
                        <Link href="/meeting-minutes" className={styles.dropdownItem}>
                          회의록
                        </Link>
                      </div>
                    )}
                  </div>

                  {/* 전자결재 드롭다운 */}
                  <div className={styles.dropdownContainer} data-dropdown="approval">
                    <button
                      className={`${styles.menuLink} ${styles.menuLinkInactive} ${styles.dropdownButton}`}
                      onClick={() => {
                        setIsApprovalDropdownOpen(!isApprovalDropdownOpen);
                        setIsCustomerDropdownOpen(false);
                        setIsWorkDropdownOpen(false);
                        setIsCooperationDropdownOpen(false);
                      }}
                    >
                      전자결재
                      <ChevronDown
                        className={`${styles.dropdownIcon} ${
                          isApprovalDropdownOpen ? styles.dropdownIconRotated : ""
                        }`}
                      />
                    </button>
                    {isApprovalDropdownOpen && (
                      <div className={styles.dropdownMenu}>
                        <Link href="/approval" className={styles.dropdownItem}>
                          결재관리
                        </Link>
                        <Link
                          href={isAdmin || isSuperAdmin ? "/contracts/admin" : "/contracts/pending"}
                          className={styles.dropdownItem}
                        >
                          전자계약
                        </Link>
                        {(isAdmin || isSuperAdmin) && (
                          <Link href="/admin/form-builder" className={styles.dropdownItem}>
                            양식 빌더
                          </Link>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 협업관리 드롭다운 - 모든 사용자 표시 */}
                  <div className={styles.dropdownContainer} data-dropdown="cooperation">
                    <button
                      className={`${styles.menuLink} ${styles.menuLinkInactive} ${styles.dropdownButton}`}
                      onClick={() => {
                        setIsCooperationDropdownOpen(!isCooperationDropdownOpen);
                        setIsCustomerDropdownOpen(false);
                        setIsWorkDropdownOpen(false);
                        setIsApprovalDropdownOpen(false);
                        setIsSalesSupportDropdownOpen(false);
                      }}
                    >
                      협업관리
                      <ChevronDown
                        className={`${styles.dropdownIcon} ${
                          isCooperationDropdownOpen ? styles.dropdownIconRotated : ""
                        }`}
                      />
                    </button>
                    {isCooperationDropdownOpen && (
                      <div className={styles.dropdownMenu}>
                        <Link href="/work-cooperation" className={styles.dropdownItem}>
                          요청 게시판
                        </Link>
                      </div>
                    )}
                  </div>

                  {/* 영업지원 드롭다운 - 모든 사용자 표시 */}
                  <div className={styles.dropdownContainer} data-dropdown="sales-support">
                    <button
                      className={`${styles.menuLink} ${styles.menuLinkInactive} ${styles.dropdownButton}`}
                      onClick={() => {
                        setIsSalesSupportDropdownOpen(!isSalesSupportDropdownOpen);
                        setIsCustomerDropdownOpen(false);
                        setIsWorkDropdownOpen(false);
                        setIsApprovalDropdownOpen(false);
                        setIsCooperationDropdownOpen(false);
                      }}
                    >
                      영업지원
                      <ChevronDown
                        className={`${styles.dropdownIcon} ${
                          isSalesSupportDropdownOpen ? styles.dropdownIconRotated : ""
                        }`}
                      />
                    </button>
                    {isSalesSupportDropdownOpen && (
                      <div className={styles.dropdownMenu}>
                        <Link href="/sales-support" className={styles.dropdownItem}>
                          업무 지원
                        </Link>
                        <Link href="/sales-consultations" className={styles.dropdownItem}>
                          상담게시판
                        </Link>
                      </div>
                    )}
                  </div>
                  {/* 교육원 담당자는 교육원 요청 메뉴만 표시 */}
                  {isInstitutionManager ? (
                    <Link
                      href="/institution-requests"
                      className={`inline-flex items-center px-4 py-2 border-b-2 border-transparent text-sm font-medium text-decoration-none transition-all duration-200 ${
                        pathname === "/institution-requests" 
                          ? "border-blue-500 text-gray-900 dark:text-gray-100" 
                          : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md"
                      }`}
                    >
                      교육원 요청
                    </Link>
                  ) : (
                    <>
                      {/* 담당자/소속팀장 또는 관리자에게만 교육원 요청 메뉴 표시 */}
                      {(isManagerOrTeamLeader || isAdmin || isSuperAdmin) && (
                        <Link
                          href="/institution-requests"
                          className={`inline-flex items-center px-4 py-2 border-b-2 border-transparent text-sm font-medium text-decoration-none transition-all duration-200 ${
                            pathname === "/institution-requests" 
                              ? "border-blue-500 text-gray-900 dark:text-gray-100" 
                              : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md"
                          }`}
                        >
                          교육원 요청
                        </Link>
                      )}
                    </>
                  )}
                  {isSuperAdmin ? (
                    <Link
                      href="/admin"
                      className={`${styles.menuLink} ${
                        pathname.startsWith("/admin") ? styles.menuLinkActive : styles.menuLinkInactive
                      }`}
                    >
                      어드민
                    </Link>
                  ) : isAdmin ? (
                    <Link
                      href="/admin"
                      className={`${styles.menuLink} ${
                        pathname.startsWith("/admin") ? styles.menuLinkActive : styles.menuLinkInactive
                      }`}
                    >
                      관리자
                    </Link>
                  ) : null}
                </>
              )}
            </div>
            )}
          </div>

          {/* Desktop Menu */}
          <div className="flex items-center gap-4">
            {user ? (
              <div className="flex items-center gap-4">
                {/* 특정 기관 계정은 로그아웃 버튼만 표시 */}
                {isRestrictedInstitution ? (
                  <button onClick={handleLogout} className="flex items-center px-3 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md transition-all duration-200 border-none bg-none cursor-pointer">
                    로그아웃
                  </button>
                ) : (
                  <>
                <span className="text-sm font-medium text-gray-900 dark:text-gray-100 transition-colors duration-300">
                  {user.name || "사용자"} ({user.email})
                </span>

                {/* 프로필 사진 */}
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-blue-500 text-white flex items-center justify-center text-sm font-semibold border-2 border-gray-200 dark:border-gray-600">
                    {userAvatar ? (
                      <img
                        src={userAvatar}
                        alt="Profile"
                        className="w-full h-full rounded-full object-cover"
                      />
                    ) : (
                      <User className="w-4 h-4 text-gray-400" />
                    )}
                  </div>
                  {!isInstitutionManager && (
                    <Link href="/profile" className="text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 transition-colors duration-200">
                      프로필
                    </Link>
                  )}
                </div>

                <button onClick={handleLogout} className="flex items-center px-3 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md transition-all duration-200 border-none bg-none cursor-pointer">
                  로그아웃
                </button>
                  </>
                )}
              </div>
            ) : (
              <Link href="/auth/login" className="text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 transition-colors duration-200">
                로그인
              </Link>
            )}
          </div>

          {/* Mobile menu button - 특정 기관 계정은 숨김 */}
          {!isRestrictedInstitution && (
          <div className="md:hidden">
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="flex items-center justify-center p-2 rounded-md text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-all duration-200 border-none bg-none cursor-pointer"
            >
              <span className="sr-only">메뉴 열기</span>
              {/* Hamburger icon */}
              <svg
                className={`w-6 h-6 ${isMenuOpen ? "hidden" : "block"}`}
                xmlns="http://www.w3.org/2000/svg"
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
              {/* Close icon */}
              <svg
                className={`w-6 h-6 ${isMenuOpen ? "block" : "hidden"}`}
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>
          )}
        </nav>
      </div>

      {/* Mobile menu - 특정 기관 계정은 숨김 */}
      {!isRestrictedInstitution && (
      <div
        className={`${
          isMenuOpen ? "block" : "hidden"
        } md:hidden bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700`}
      >
        <div className="pt-2 pb-3 flex flex-col gap-1">
              {isWonsusaBranch ? (
            <div className="border-b border-gray-200 dark:border-gray-700" data-dropdown="customer">
              <button
                className="flex items-center justify-between w-full px-3 py-2 text-base font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 hover:border-l-4 hover:border-gray-300 dark:hover:border-gray-600 hover:text-gray-900 dark:hover:text-gray-100 transition-all duration-200 border-l-4 border-transparent bg-none border-none cursor-pointer"
                onClick={() => {
                  setIsCustomerDropdownOpen(!isCustomerDropdownOpen);
                  setIsWorkDropdownOpen(false);
                  setIsApprovalDropdownOpen(false);
                  setIsCooperationDropdownOpen(false);
                }}
              >
                CRM
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isCustomerDropdownOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              {isCustomerDropdownOpen && (
                <div className="bg-gray-50 dark:bg-gray-700 border-t border-gray-200 dark:border-gray-600">
                  <Link href="/sales" className="block px-3 py-2 pl-8 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-600 hover:border-l-4 hover:border-blue-500 hover:text-gray-900 dark:hover:text-gray-100 transition-all duration-200 border-l-4 border-transparent">
                    매출등록
                  </Link>
                  <Link href="/crm" className="block px-3 py-2 pl-8 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-600 hover:border-l-4 hover:border-blue-500 hover:text-gray-900 dark:hover:text-gray-100 transition-all duration-200 border-l-4 border-transparent">
                    학생관리
                  </Link>
                  <Link
                    href="/prospect-register"
                    className="block px-3 py-2 pl-8 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-600 hover:border-l-4 hover:border-blue-500 hover:text-gray-900 dark:hover:text-gray-100 transition-all duration-200 border-l-4 border-transparent"
                  >
                    가망등록
                  </Link>
                </div>
              )}
            </div>
          ) : isHanpyeongsaengBranch ? (
            // 한평생교육지점 사용자는 학생관리만 표시
            <Link 
              href="/crm" 
              className={`block px-3 py-2 text-base font-medium text-decoration-none transition-all duration-200 ${
                pathname === "/crm" 
                  ? "bg-blue-50 dark:bg-blue-900/20 border-l-4 border-blue-500 text-blue-700 dark:text-blue-300 font-semibold" 
                  : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 hover:border-l-4 hover:border-gray-300 dark:hover:border-gray-600 hover:text-gray-900 dark:hover:text-gray-100"
              }`}
            >
              학생관리
            </Link>
          ) : (
            <>
              <Link 
                href="/" 
                className={`block px-3 py-2 text-base font-medium text-decoration-none transition-all duration-200 ${
                  pathname === "/" 
                    ? "bg-blue-50 dark:bg-blue-900/20 border-l-4 border-blue-500 text-blue-700 dark:text-blue-300 font-semibold" 
                    : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 hover:border-l-4 hover:border-gray-300 dark:hover:border-gray-600 hover:text-gray-900 dark:hover:text-gray-100"
                }`}
              >
                홈
              </Link>
              {/* 모바일에서도 드롭다운 메뉴 - 모든 부서 표시 */}
              {
                <div className="border-b border-gray-200 dark:border-gray-700" data-dropdown="customer">
                  <button
                    className="flex items-center justify-between w-full px-3 py-2 text-base font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 hover:border-l-4 hover:border-gray-300 dark:hover:border-gray-600 hover:text-gray-900 dark:hover:text-gray-100 transition-all duration-200 border-l-4 border-transparent bg-none border-none cursor-pointer"
                    onClick={() => {
                      setIsCustomerDropdownOpen(!isCustomerDropdownOpen);
                      setIsWorkDropdownOpen(false);
                      setIsApprovalDropdownOpen(false);
                      setIsCooperationDropdownOpen(false);
                    }}
                  >
                    CRM
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 ${
                        isCustomerDropdownOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {isCustomerDropdownOpen && (
                    <div className="bg-gray-50 dark:bg-gray-700 border-t border-gray-200 dark:border-gray-600">
                      <Link href="/sales" className="block px-3 py-2 pl-8 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-600 hover:border-l-4 hover:border-blue-500 hover:text-gray-900 dark:hover:text-gray-100 transition-all duration-200 border-l-4 border-transparent">
                        매출등록
                      </Link>
                      <Link href="/crm" className="block px-3 py-2 pl-8 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-600 hover:border-l-4 hover:border-blue-500 hover:text-gray-900 dark:hover:text-gray-100 transition-all duration-200 border-l-4 border-transparent">
                        학생관리
                      </Link>
                      <Link
                        href="/prospect-register"
                        className="block px-3 py-2 pl-8 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-600 hover:border-l-4 hover:border-blue-500 hover:text-gray-900 dark:hover:text-gray-100 transition-all duration-200 border-l-4 border-transparent"
                      >
                        가망고객
                      </Link>
                      <Link
                        href="/attendance"
                        className="block px-3 py-2 pl-8 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-600 hover:border-l-4 hover:border-blue-500 hover:text-gray-900 dark:hover:text-gray-100 transition-all duration-200 border-l-4 border-transparent"
                      >
                        실무교육
                      </Link>
                    </div>
                  )}
                </div>
              }
              <Link 
                href="/ranking" 
                className={`block px-3 py-2 text-base font-medium text-decoration-none transition-all duration-200 ${
                  pathname === "/ranking" 
                    ? "bg-blue-50 dark:bg-blue-900/20 border-l-4 border-blue-500 text-blue-700 dark:text-blue-300 font-semibold" 
                    : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 hover:border-l-4 hover:border-gray-300 dark:hover:border-gray-600 hover:text-gray-900 dark:hover:text-gray-100"
                }`}
              >
                랭킹
              </Link>
              
              {/* 모바일 업무관리 드롭다운 */}
              <div className={styles.mobileDropdownContainer} data-dropdown="work">
                <button
                  className={styles.mobileDropdownButton}
                  onClick={() => {
                    setIsWorkDropdownOpen(!isWorkDropdownOpen);
                    setIsCustomerDropdownOpen(false);
                    setIsApprovalDropdownOpen(false);
                    setIsCooperationDropdownOpen(false);
                  }}
                >
                  업무관리
                  <ChevronDown
                    className={`${styles.mobileDropdownIcon} ${
                      isWorkDropdownOpen ? styles.dropdownIconRotated : ""
                    }`}
                  />
                </button>
                {isWorkDropdownOpen && (
                  <div className={styles.mobileDropdownMenu}>
                    <Link href="/todo" className={styles.mobileDropdownItem}>
                      업무보드
                    </Link>
                    <Link href="/board" className={styles.mobileDropdownItem}>
                      게시판
                    </Link>
                    <Link href="/meeting-rooms" className={styles.mobileDropdownItem}>
                      회의실 예약
                    </Link>
                    {(isAdmin || isSuperAdmin) && (
                      <Link href="/commission-guide" className={styles.mobileDropdownItem}>
                        수당 공지
                      </Link>
                    )}
                    <Link href="/meeting-minutes" className={styles.mobileDropdownItem}>
                      회의록
                    </Link>
                  </div>
                )}
              </div>

              {/* 모바일 전자결재 드롭다운 */}
              <div className={styles.mobileDropdownContainer} data-dropdown="approval">
                <button
                  className={styles.mobileDropdownButton}
                  onClick={() => {
                    setIsApprovalDropdownOpen(!isApprovalDropdownOpen);
                    setIsCustomerDropdownOpen(false);
                    setIsWorkDropdownOpen(false);
                    setIsCooperationDropdownOpen(false);
                  }}
                >
                  전자결재
                  <ChevronDown
                    className={`${styles.mobileDropdownIcon} ${
                      isApprovalDropdownOpen ? styles.dropdownIconRotated : ""
                    }`}
                  />
                </button>
                {isApprovalDropdownOpen && (
                  <div className={styles.mobileDropdownMenu}>
                    <Link href="/approval" className={styles.mobileDropdownItem}>
                      결재관리
                    </Link>
                    <Link
                      href={isAdmin || isSuperAdmin ? "/contracts/admin" : "/contracts/pending"}
                      className={styles.mobileDropdownItem}
                    >
                      전자계약
                    </Link>
                    {(isAdmin || isSuperAdmin) && (
                      <Link href="/admin/form-builder" className={styles.mobileDropdownItem}>
                        양식 빌더
                      </Link>
                    )}
                  </div>
                )}
              </div>

              {/* 모바일 협업관리 드롭다운 */}
              <div className={styles.mobileDropdownContainer} data-dropdown="cooperation">
                <button
                  className={styles.mobileDropdownButton}
                  onClick={() => {
                    setIsCooperationDropdownOpen(!isCooperationDropdownOpen);
                    setIsCustomerDropdownOpen(false);
                    setIsWorkDropdownOpen(false);
                    setIsApprovalDropdownOpen(false);
                    setIsSalesSupportDropdownOpen(false);
                  }}
                >
                  협업관리
                  <ChevronDown
                    className={`${styles.mobileDropdownIcon} ${
                      isCooperationDropdownOpen ? styles.dropdownIconRotated : ""
                    }`}
                  />
                </button>
                {isCooperationDropdownOpen && (
                  <div className={styles.mobileDropdownMenu}>
                      <Link href="/work-cooperation" className={styles.mobileDropdownItem}>
                      요청 게시판
                      </Link>
                  </div>
                    )}
              </div>

              {/* 모바일 영업지원 드롭다운 */}
              <div className={styles.mobileDropdownContainer} data-dropdown="sales-support">
                <button
                  className={styles.mobileDropdownButton}
                  onClick={() => {
                    setIsSalesSupportDropdownOpen(!isSalesSupportDropdownOpen);
                    setIsCustomerDropdownOpen(false);
                    setIsWorkDropdownOpen(false);
                    setIsApprovalDropdownOpen(false);
                    setIsCooperationDropdownOpen(false);
                  }}
                >
                  영업지원
                  <ChevronDown
                    className={`${styles.mobileDropdownIcon} ${
                      isSalesSupportDropdownOpen ? styles.dropdownIconRotated : ""
                    }`}
                  />
                </button>
                {isSalesSupportDropdownOpen && (
                  <div className={styles.mobileDropdownMenu}>
                    <Link href="/sales-support" className={styles.mobileDropdownItem}>
                      업무 지원
                    </Link>
                    <Link href="/sales-consultations" className={styles.mobileDropdownItem}>
                      상담게시판
                    </Link>
                  </div>
                )}
              </div>
              {/* 교육원 담당자는 교육원 요청 메뉴만 표시 */}
              {isInstitutionManager ? (
                <Link 
                  href="/institution-requests" 
                  className={`block px-3 py-2 text-base font-medium text-decoration-none transition-all duration-200 ${
                    pathname === "/institution-requests" 
                      ? "bg-blue-50 dark:bg-blue-900/20 border-l-4 border-blue-500 text-blue-700 dark:text-blue-300 font-semibold" 
                      : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 hover:border-l-4 hover:border-gray-300 dark:hover:border-gray-600 hover:text-gray-900 dark:hover:text-gray-100"
                  }`}
                >
                  교육원 요청
                </Link>
              ) : (
                <>
                  {/* 담당자/소속팀장 또는 관리자에게만 교육원 요청 메뉴 표시 */}
                  {(isManagerOrTeamLeader || isAdmin || isSuperAdmin) && (
                    <Link 
                      href="/institution-requests" 
                      className={`block px-3 py-2 text-base font-medium text-decoration-none transition-all duration-200 ${
                        pathname === "/institution-requests" 
                          ? "bg-blue-50 dark:bg-blue-900/20 border-l-4 border-blue-500 text-blue-700 dark:text-blue-300 font-semibold" 
                          : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 hover:border-l-4 hover:border-gray-300 dark:hover:border-gray-600 hover:text-gray-900 dark:hover:text-gray-100"
                      }`}
                    >
                      교육원 요청
                    </Link>
                  )}
                </>
              )}
              {isSuperAdmin ? (
                <Link href="/admin" className={styles.mobileMenuItem}>
                  슈퍼 어드민
                </Link>
              ) : isAdmin ? (
                <Link href="/admin" className={styles.mobileMenuItem}>
                  관리자
                </Link>
              ) : null}
            </>
          )}
        </div>
        <div className="pt-4 pb-3 border-t border-gray-200 dark:border-gray-700">
          {user ? (
            <div className="flex flex-col gap-2">
              <div className="px-4">
                <div className="flex items-center gap-3">
                  {/* 모바일 프로필 사진 */}
                  <div className="w-6 h-6 rounded-full overflow-hidden bg-gray-200 dark:bg-gray-600 flex items-center justify-center">
                    {userAvatar ? (
                      <img
                        src={userAvatar}
                        alt="Profile"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-4 h-4 text-gray-400" />
                    )}
                  </div>
                  <div className="flex flex-col">
                    <div className="text-base font-medium text-gray-900 dark:text-gray-100">
                      {user.name || "사용자"}
                    </div>
                    <div className="text-sm font-medium text-gray-600 dark:text-gray-400">{user.email}</div>
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                {!isInstitutionManager && (
                  <Link href="/profile" className="block w-full text-left px-4 py-2 text-base font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700 transition-all duration-200">
                    프로필
                  </Link>
                )}
                <button
                  onClick={handleLogout}
                  className="block w-full text-left px-4 py-2 text-base font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700 transition-all duration-200 border-none bg-none cursor-pointer"
                >
                  로그아웃
                </button>
              </div>
            </div>
          ) : (
            <div className="px-4">
              <Link href="/auth/login" className="block w-full text-center px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md text-decoration-none transition-all duration-200">
                로그인
              </Link>
            </div>
          )}
        </div>
      </div>
      )}
    </header>
  );
}
