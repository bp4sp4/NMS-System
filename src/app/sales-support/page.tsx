"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState, useRef, useLayoutEffect } from "react";
import Header from "@/components/Navigation";
import { AlertTriangle } from "lucide-react";
import styles from "../work-cooperation/page.module.css";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import { useMaintenanceCheck } from "@/utils/maintenanceCheck";
import ServiceCatalog from "../work-cooperation/ServiceCatalog";
import {
  practicalSections,
  educationSections,
  marketingSections,
} from "../work-cooperation/serviceData";

export default function SalesSupportPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const { MaintenanceGuard } = useMaintenanceCheck();

  // 메인 탭 상태 (실무지원 / 교육지원 / 마케팅지원) - 초기값: "practical" (실무지원)
  const [activeMainTab, setActiveMainTab] = useState<"practical" | "education" | "marketing">("practical");
  
  // 탭 슬라이더 위치를 위한 ref
  const mainTabsRef = useRef<HTMLDivElement>(null);
  const tabButtonRefs = useRef<{ [key: string]: HTMLButtonElement | null }>({});
  
  // 메인 탭 슬라이더 위치 업데이트 함수
  const updateMainSliderPosition = () => {
    if (mainTabsRef.current && tabButtonRefs.current[activeMainTab]) {
      const activeButton = tabButtonRefs.current[activeMainTab];
      const tabsContainer = mainTabsRef.current;
      
      if (activeButton && tabsContainer) {
        const containerRect = tabsContainer.getBoundingClientRect();
        const buttonRect = activeButton.getBoundingClientRect();
        
        if (buttonRect.width > 0) {
          const translateX = buttonRect.left - containerRect.left - 4; // padding 0.25rem (4px) 고려
          
          // CSS 변수 설정 (슬라이더 애니메이션용)
          tabsContainer.style.setProperty("--slider-transform", `${translateX}px`);
          tabsContainer.style.setProperty("--slider-width", `${buttonRect.width}px`);
          
          return true;
        }
      }
    }
    return false;
  };

  // 메인 탭 변경 시 슬라이더 위치 업데이트 (useLayoutEffect로 초기 렌더링 시 즉시 실행)
  useLayoutEffect(() => {
    // 즉시 실행
    updateMainSliderPosition();
    // requestAnimationFrame으로 한 번 더 확실하게
    requestAnimationFrame(() => {
      updateMainSliderPosition();
      requestAnimationFrame(() => {
        updateMainSliderPosition();
      });
    });
  }, [activeMainTab]);

  // 메인 탭 슬라이더 위치 업데이트 (추가 안전장치)
  useEffect(() => {
    const updatePosition = () => {
      requestAnimationFrame(() => {
        const success = updateMainSliderPosition();
        if (!success) {
          // 실패 시 여러 번 재시도
          requestAnimationFrame(() => {
            updateMainSliderPosition();
          });
        }
      });
    };
    
    // DOM이 완전히 렌더링된 후 위치 업데이트 (여러 번 시도)
    const timeoutIds = [
      setTimeout(updatePosition, 0),
      setTimeout(updatePosition, 50),
      setTimeout(updatePosition, 100),
      setTimeout(updatePosition, 200),
      setTimeout(updatePosition, 300),
      setTimeout(updatePosition, 500),
      setTimeout(updatePosition, 800),
    ];
    
    // 페이지 로드 후에도 한 번 더 업데이트
    if (document.readyState === 'complete') {
      updatePosition();
    } else {
      window.addEventListener('load', updatePosition);
    }
    
    // 리사이즈 시 위치 업데이트
    window.addEventListener("resize", updatePosition);
    
    // MutationObserver로 DOM 변경 감지
    const observer = new MutationObserver(() => {
      updatePosition();
    });
    
    if (mainTabsRef.current) {
      observer.observe(mainTabsRef.current, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style'],
      });
    }
    
    return () => {
      timeoutIds.forEach(clearTimeout);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener('load', updatePosition);
      observer.disconnect();
    };
  }, [activeMainTab]);

  useEffect(() => {
    if (!isLoading && !user) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  if (isLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.loadingContainer}>
          <div className={styles.spinner}></div>
          <p className={styles.loadingText}>로딩 중...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <MaintenanceGuard>
      <ThemeWrapper>
        <div className={styles.container}>
          <Header />

          <div className={styles.contentWrapper}>
            {/* 메인 탭 */}
            <div className={styles.headerTop}>
              <div ref={mainTabsRef} className={styles.mainTabs}>
                <button
                  ref={(el) => {
                    tabButtonRefs.current["practical"] = el;
                  }}
                  onClick={() => setActiveMainTab("practical")}
                  className={`${styles.mainTabButton} ${
                    activeMainTab === "practical" ? styles.mainTabButtonActive : ""
                  }`}
                >
                  실무지원
                </button>
                <button
                  ref={(el) => {
                    tabButtonRefs.current["education"] = el;
                  }}
                  onClick={() => setActiveMainTab("education")}
                  className={`${styles.mainTabButton} ${
                    activeMainTab === "education" ? styles.mainTabButtonActive : ""
                  }`}
                >
                  교육지원
                </button>
                <button
                  ref={(el) => {
                    tabButtonRefs.current["marketing"] = el;
                  }}
                  onClick={() => setActiveMainTab("marketing")}
                  className={`${styles.mainTabButton} ${
                    activeMainTab === "marketing" ? styles.mainTabButtonActive : ""
                  }`}
                >
                  마케팅지원
                </button>
              </div>
            </div>

            {/* 실무지원 탭 컨텐츠 */}
            {activeMainTab === "practical" && (
              <>
                <div className={styles.developmentNotice}>
                  <AlertTriangle size={20} className={styles.noticeIcon} />
                  <div className={styles.noticeContent}>
                    <p className={styles.noticeTitle}>현재 개발 진행 중입니다</p>
                    <p className={styles.noticeMessage}>
                      서비스 카탈로그는 준비 중입니다. 필요한 서비스는 <strong>요청 관리</strong>에서 요청해주세요.
                    </p>
                  </div>
                </div>
                <ServiceCatalog sections={practicalSections} />
              </>
            )}

            {/* 교육지원 탭 컨텐츠 */}
            {activeMainTab === "education" && (
              <>
                <div className={styles.developmentNotice}>
                  <AlertTriangle size={20} className={styles.noticeIcon} />
                  <div className={styles.noticeContent}>
                    <p className={styles.noticeTitle}>현재 개발 진행 중입니다</p>
                    <p className={styles.noticeMessage}>
                      서비스 카탈로그는 준비 중입니다. 필요한 서비스는 <strong>요청 관리</strong>에서 요청해주세요.
                    </p>
                  </div>
                </div>
                <ServiceCatalog sections={educationSections} />
              </>
            )}

            {/* 마케팅지원 탭 컨텐츠 */}
            {activeMainTab === "marketing" && (
              <>
                <div className={styles.developmentNotice}>
                  <AlertTriangle size={20} className={styles.noticeIcon} />
                  <div className={styles.noticeContent}>
                    <p className={styles.noticeTitle}>현재 개발 진행 중입니다</p>
                    <p className={styles.noticeMessage}>
                      서비스 카탈로그는 준비 중입니다. 필요한 서비스는 <strong>요청 관리</strong>에서 요청해주세요.
                    </p>
                  </div>
                </div>
                <ServiceCatalog sections={marketingSections} />
              </>
            )}
          </div>
        </div>
      </ThemeWrapper>
    </MaintenanceGuard>
  );
}

