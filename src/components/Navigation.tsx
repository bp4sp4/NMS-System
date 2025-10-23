"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logger } from "@/lib/logger";
import { useAuth } from "./AuthContext";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { User, ChevronDown } from "lucide-react";
import styles from "./Navigation.module.css";

export default function Navigation() {
  const { user, signOut } = useAuth();
  const pathname = usePathname();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);
  const [isWorkDropdownOpen, setIsWorkDropdownOpen] = useState(false);
  const [isApprovalDropdownOpen, setIsApprovalDropdownOpen] = useState(false);
  const [isCooperationDropdownOpen, setIsCooperationDropdownOpen] = useState(false);

  // 프리랜서 여부 확인
  const isFreelancer = user?.positions?.name === "프리랜서" || user?.position === "프리랜서";

  // 브랜드마케팅본부 여부 확인 (고객관리 메뉴 표시)
  // 모든 부서에서 고객관리 메뉴 표시
  const isBrandMarketing = user?.branch === "브랜드마케팅본부";

  useEffect(() => {
    if (user) {
      // 관리자 권한 확인 (이메일 기반 또는 is_admin 컬럼 기반)
      const checkAdminStatus = () => {
        // 방법 1: 이메일 기반 확인
        const isAdminByEmail =
          user.email?.includes("admin") || user.email === "admin@korhrd.com";
        const isSuperAdminByEmail = user.email === "admin@korhrd.com";

        // 방법 2: is_admin 컬럼 확인 (있는 경우)
        const isAdminByFlag = user.is_admin === true;
        const isSuperAdminByFlag = user.is_super_admin === true;

        setIsAdmin(isAdminByEmail || isAdminByFlag || isSuperAdminByFlag);
        setIsSuperAdmin(isSuperAdminByEmail || isSuperAdminByFlag);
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

  return (
    <header className={styles.header}>
      <div className={styles.container}>
        <nav className={styles.nav}>
          <div className={styles.leftSection}>
            <Link href="/" className={styles.logoSection}>
              <div className={styles.logo}>
                <img
                  src="/images/logo2.png"
                  alt="logo"
                  className={styles.logoImage}
                />
              </div>
            </Link>
            <div className={styles.menuItems}>
              <Link
                href="/"
                className={`${styles.menuLink} ${
                  pathname === "/" ? styles.menuLinkActive : styles.menuLinkInactive
                }`}
              >
                홈
              </Link>
              {/* 고객관리 드롭다운 - 모든 부서 표시 */}
              {
                <div className={styles.dropdownContainer}>
                  <button
                    className={`${styles.menuLink} ${styles.menuLinkInactive} ${styles.dropdownButton}`}
                    onClick={() => {
                      setIsCustomerDropdownOpen(!isCustomerDropdownOpen);
                      setIsWorkDropdownOpen(false);
                      setIsApprovalDropdownOpen(false);
                      setIsCooperationDropdownOpen(false);
                    }}
                  >
                    CRM
                    <ChevronDown
                      className={`${styles.dropdownIcon} ${
                        isCustomerDropdownOpen ? styles.dropdownIconRotated : ""
                      }`}
                    />
                  </button>
                  {isCustomerDropdownOpen && (
                    <div className={styles.dropdownMenu}>
                      <Link href="/sales" className={styles.dropdownItem}>
                        매출등록
                      </Link>
                      <Link href="/crm" className={styles.dropdownItem}>
                        학생관리
                      </Link>
                      <Link
                        href="/prospect-register"
                        className={styles.dropdownItem}
                      >
                        가망등록
                      </Link>
                      <Link href="/attendance" className={styles.dropdownItem}>
                        실무교육
                      </Link>
                    </div>
                  )}
                </div>
              }
              <Link
                href="/ranking"
                className={`${styles.menuLink} ${
                  pathname === "/ranking" ? styles.menuLinkActive : styles.menuLinkInactive
                }`}
              >
                랭킹
              </Link>
              
              {/* 업무관리 드롭다운 */}
              <div className={styles.dropdownContainer}>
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
                    <Link href="/board" className={styles.dropdownItem}>
                      게시판
                    </Link>
                    <Link href="/meeting-rooms" className={styles.dropdownItem}>
                      회의실 예약
                    </Link>
                  </div>
                )}
              </div>

              {/* 전자결재 드롭다운 */}
              <div className={styles.dropdownContainer}>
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
                    <Link href="/contracts" className={styles.dropdownItem}>
                      전자계약
                    </Link>
                  </div>
                )}
              </div>

              {/* 협업관리 드롭다운 */}
              <div className={styles.dropdownContainer}>
                <button
                  className={`${styles.menuLink} ${styles.menuLinkInactive} ${styles.dropdownButton}`}
                  onClick={() => {
                    setIsCooperationDropdownOpen(!isCooperationDropdownOpen);
                    setIsCustomerDropdownOpen(false);
                    setIsWorkDropdownOpen(false);
                    setIsApprovalDropdownOpen(false);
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
                    {!isFreelancer && (
                      <Link href="/work-cooperation" className={styles.dropdownItem}>
                        업무협조요청
                      </Link>
                    )}
                    <Link href="/sales-consultations" className={styles.dropdownItem}>
                      상담게시판
                    </Link>
                  </div>
                )}
              </div>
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
            </div>
          </div>

          {/* Desktop Menu */}
          <div className={styles.rightSection}>
            {user ? (
              <div className={styles.userInfo}>
                <span className={styles.userName}>
                  {user.name || "사용자"} ({user.email})
                </span>

                {/* 프로필 사진 */}
                <div className={styles.userProfile}>
                  <div className={styles.userAvatarPlaceholder}>
                    {userAvatar ? (
                      <img
                        src={userAvatar}
                        alt="Profile"
                        className={styles.userAvatar}
                      />
                    ) : (
                      <User className="w-4 h-4 text-gray-400" />
                    )}
                  </div>
                  <Link href="/profile" className={styles.userNameLink}>
                    프로필
                  </Link>
                </div>

                <button onClick={handleLogout} className={styles.logoutButton}>
                  로그아웃
                </button>
              </div>
            ) : (
              <Link href="/auth/login" className={styles.userNameLink}>
                로그인
              </Link>
            )}
          </div>

          {/* Mobile menu button */}
          <div className={styles.mobileMenuContainer}>
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className={styles.mobileMenuButton}
            >
              <span className={styles.srOnly}>메뉴 열기</span>
              {/* Hamburger icon */}
              <svg
                className={`${styles.mobileMenuIcon} ${
                  isMenuOpen
                    ? styles.mobileMenuIconHidden
                    : styles.mobileMenuIconVisible
                }`}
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
                className={`${styles.mobileMenuIcon} ${
                  isMenuOpen
                    ? styles.mobileMenuIconVisible
                    : styles.mobileMenuIconHidden
                }`}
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
        </nav>
      </div>

      {/* Mobile menu */}
      <div
        className={`${
          isMenuOpen ? styles.mobileMenuVisible : styles.mobileMenuHidden
        } ${styles.mobileMenuContainer}`}
      >
        <div className={styles.mobileMenuItems}>
          <Link 
            href="/" 
            className={`${styles.mobileMenuItem} ${
              pathname === "/" ? styles.mobileMenuItemActive : ""
            }`}
          >
            홈
          </Link>
          {/* 모바일에서도 드롭다운 메뉴 - 모든 부서 표시 */}
          {
            <div className={styles.mobileDropdownContainer}>
              <button
                className={styles.mobileDropdownButton}
                onClick={() => {
                  setIsCustomerDropdownOpen(!isCustomerDropdownOpen);
                  setIsWorkDropdownOpen(false);
                  setIsApprovalDropdownOpen(false);
                  setIsCooperationDropdownOpen(false);
                }}
              >
                CRM
                <ChevronDown
                  className={`${styles.mobileDropdownIcon} ${
                    isCustomerDropdownOpen ? styles.dropdownIconRotated : ""
                  }`}
                />
              </button>
              {isCustomerDropdownOpen && (
                <div className={styles.mobileDropdownMenu}>
                  <Link href="/sales" className={styles.mobileDropdownItem}>
                    매출등록
                  </Link>
                  <Link href="/crm" className={styles.mobileDropdownItem}>
                    학생관리
                  </Link>
                  <Link
                    href="/prospect-register"
                    className={styles.mobileDropdownItem}
                  >
                    가망고객
                  </Link>
                  <Link
                    href="/attendance"
                    className={styles.mobileDropdownItem}
                  >
                    실무교육
                  </Link>
                </div>
              )}
            </div>
          }
          <Link 
            href="/ranking" 
            className={`${styles.mobileMenuItem} ${
              pathname === "/ranking" ? styles.mobileMenuItemActive : ""
            }`}
          >
            랭킹
          </Link>
          
          {/* 모바일 업무관리 드롭다운 */}
          <div className={styles.mobileDropdownContainer}>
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
                <Link href="/board" className={styles.mobileDropdownItem}>
                  게시판
                </Link>
                <Link href="/meeting-rooms" className={styles.mobileDropdownItem}>
                  회의실 예약
                </Link>
              </div>
            )}
          </div>

          {/* 모바일 전자결재 드롭다운 */}
          <div className={styles.mobileDropdownContainer}>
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
                <Link href="/contracts" className={styles.mobileDropdownItem}>
                  전자계약
                </Link>
              </div>
            )}
          </div>

          {/* 모바일 협업관리 드롭다운 */}
          <div className={styles.mobileDropdownContainer}>
            <button
              className={styles.mobileDropdownButton}
              onClick={() => {
                setIsCooperationDropdownOpen(!isCooperationDropdownOpen);
                setIsCustomerDropdownOpen(false);
                setIsWorkDropdownOpen(false);
                setIsApprovalDropdownOpen(false);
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
                {!isFreelancer && (
                  <Link href="/work-cooperation" className={styles.mobileDropdownItem}>
                    업무협조요청
                  </Link>
                )}
                <Link href="/sales-consultations" className={styles.mobileDropdownItem}>
                  상담게시판
                </Link>
              </div>
            )}
          </div>
          {isSuperAdmin ? (
            <Link href="/admin" className={styles.mobileMenuItem}>
              슈퍼 어드민
            </Link>
          ) : isAdmin ? (
            <Link href="/admin" className={styles.mobileMenuItem}>
              관리자
            </Link>
          ) : null}
        </div>
        <div className={styles.mobileUserSection}>
          {user ? (
            <div className={styles.mobileUserInfo}>
              <div className={styles.mobileUserHeader}>
                <div className={styles.mobileUserProfile}>
                  {/* 모바일 프로필 사진 */}
                  <div className={styles.mobileUserAvatar}>
                    {userAvatar ? (
                      <img
                        src={userAvatar}
                        alt="Profile"
                        className={styles.mobileUserAvatarImage}
                      />
                    ) : (
                      <User className="w-4 h-4 text-gray-400" />
                    )}
                  </div>
                  <div className={styles.mobileUserDetails}>
                    <div className={styles.mobileUserName}>
                      {user.name || "사용자"}
                    </div>
                    <div className={styles.mobileUserEmail}>{user.email}</div>
                  </div>
                </div>
              </div>
              <div className={styles.mobileUserActions}>
                <Link href="/profile" className={styles.mobileUserAction}>
                  프로필
                </Link>
                <button
                  onClick={handleLogout}
                  className={styles.mobileUserAction}
                >
                  로그아웃
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.mobileUserHeader}>
              <Link href="/auth/login" className={styles.mobileLoginButton}>
                로그인
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
