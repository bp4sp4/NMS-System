"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import Header from "@/components/Navigation";
import BulkUploadModal from "@/components/BulkUploadModal";
import { supabase } from "@/lib/supabase";
import {
  getInstitutionAbbreviation,
  formatPhoneNumber,
  unformatPhoneNumber,
} from "@/lib/utils";
import {
  getInstitutionBaseAmounts,
  validatePaymentAmount,
  calculateCommission,
  getAllInstitutions,
} from "@/lib/commission";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import { filterCRMDataByPermission, getUserDataAccessPermission, PermissionManager } from "@/lib/permission";
import Pagination from "@/components/Pagination";
import * as XLSX from "xlsx";
import { logCustomerCreate, logCustomerUpdate, logCustomerDelete } from "@/lib/customerActivityLog";
import styles from "./page.module.css";

interface CRMData {
  id: string;
  branch: string;
  team: string;
  manager: string;
  customerType: string;
  courseType: string;
  course: string;
  institution: string;
  customerName: string;
  contact: string;
  education: string;
  region: string;
  subRegion: string;
  status: string;
  registrationDate: string;
  lastContactDate: string;
  paymentDate: string;
  classStartDate: string;
  studentId: string;
  paymentAmount: number;
  commission: number;
  // 학점은행제 계약고객용 필드들
  subjectTheoryCount: number;
  subjectFaceToFaceCount: number;
  subjectPracticeCount: number;
  inflowPath: string;
  // 환불 상태
  refund_status?: string;
  // 수정요청 상태
  modification_request?: string;
  // 기타사항/특이사항
  notes?: string;
}

export default function CRMPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [filters, setFilters] = useState({
    years: [] as string[], // 다중 연도 선택
    months: [] as string[], // 다중 월 선택
    teams: [] as string[], // 다중 팀 선택
    managers: [] as string[], // 다중 담당자 선택
  });
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [selectAll, setSelectAll] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [isBulkUploadOpen, setIsBulkUploadOpen] = useState(false);
  const [selectedNotesItem, setSelectedNotesItem] = useState<CRMData | null>(null);
  const [isNotesModalOpen, setIsNotesModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // 기관별 기본 금액(1배 금액들) 캐시
  const [institutionBaseMap, setInstitutionBaseMap] = useState<Record<string, number[]>>({});

  const [formData, setFormData] = useState({
    customerType: "계약고객", // CRM에서는 계약고객만 등록
    courseType: "",
    course: "",
    institution: "",
    customerName: "",
    contact: "",
    education: "고등학교 졸업",
    region: "서울",
    subRegion: "도봉구",
    paymentDate: "",
    classStartDate: "", // 개강반 날짜
    studentId: "", // 학생아이디
    paymentAmount: "",
    // 학점은행제 계약고객용 필드들
    subjectTheoryCount: 0,
    subjectFaceToFaceCount: 0,
    subjectPracticeCount: 0,
    inflowPath: "기타",
    notes: "", // 기타사항/특이사항
  });

  // 기관별 기본 금액을 초기 로드 및 변경 시 갱신
  useEffect(() => {
    (async () => {
      try {
        const baseMap = await getInstitutionBaseAmounts();
        setInstitutionBaseMap(baseMap as any);
      } catch (e) {
        logger.error("기관별 기본 금액 로드 오류", e);
      }
    })();
  }, []);

  const [allCrmData, setAllCrmData] = useState<CRMData[]>([]); // 전체 데이터
  const [crmData, setCrmData] = useState<CRMData[]>([]); // 테이블 표시용 데이터
  const [calculatedCommission, setCalculatedCommission] = useState<
    number | null
  >(null);
  const [commissionMessage, setCommissionMessage] = useState<string>("");
  
  // 페이지네이션 상태
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // 다중 선택 상태 관리
  const [isYearDropdownOpen, setIsYearDropdownOpen] = useState(false);
  const [isMonthDropdownOpen, setIsMonthDropdownOpen] = useState(false);
  const [isTeamDropdownOpen, setIsTeamDropdownOpen] = useState(false);
  const [isManagerDropdownOpen, setIsManagerDropdownOpen] = useState(false);

  // 전역 스크롤 위치 저장 (모든 드롭다운이 공유)
  const globalScrollPositionRef = useRef<number>(0);
  
  // 열려있는 드롭다운 개수 추적
  const openDropdownsRef = useRef<number>(0);
  
  // 스크롤 위치 지속 추적 (매 프레임마다)
  useEffect(() => {
    const handleScroll = () => {
      const scroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
      if (scroll > 0) {
        globalScrollPositionRef.current = scroll;
        localStorage.setItem('scrollPosition', scroll.toString());
      }
    };
    
    // 스크롤 이벤트 리스너
    window.addEventListener('scroll', handleScroll, { passive: true });
    
    // requestAnimationFrame으로 지속적으로 추적 (더 확실하게)
    let rafId: number;
    const trackScroll = () => {
      const scroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
      if (scroll > 0) {
        globalScrollPositionRef.current = scroll;
        localStorage.setItem('scrollPosition', scroll.toString());
      }
      rafId = requestAnimationFrame(trackScroll);
    };
    rafId = requestAnimationFrame(trackScroll);
    
    return () => {
      window.removeEventListener('scroll', handleScroll);
      cancelAnimationFrame(rafId);
    };
  }, []);
  
  // 전역 마우스 다운/마우스 오버 리스너 - 드롭다운 관련 요소 접근 시 스크롤 위치 저장
  useEffect(() => {
    const saveScrollPosition = () => {
      const scroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
      if (scroll > 0) {
        globalScrollPositionRef.current = scroll;
        localStorage.setItem('scrollPosition', scroll.toString());
        return scroll;
      } else {
        // 스크롤이 0이어도 localStorage에서 이전 값 확인
        const saved = localStorage.getItem('scrollPosition');
        if (saved) {
          const savedNum = parseInt(saved, 10);
          if (savedNum > 0) {
            globalScrollPositionRef.current = savedNum;
            return savedNum;
          }
        }
      }
      return 0;
    };
    
    const handleGlobalMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      
      // 드롭다운 관련 요소인지 확인
      const isDropdownElement = target.closest('.relative') || 
                                 target.closest('[role="button"]') ||
                                 target.closest('.cursor-pointer');
      
      if (isDropdownElement) {
        saveScrollPosition();
      }
    };
    
    const handleGlobalMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      
      // 드롭다운 관련 요소인지 확인
      const isDropdownElement = target.closest('.relative') || 
                                 target.closest('[role="button"]') ||
                                 target.closest('.cursor-pointer');
      
      if (isDropdownElement) {
        // 마우스가 드롭다운 위에 올라가면 스크롤 위치 저장
        saveScrollPosition();
      }
    };
    
    // capture phase에서 리스너 등록 (가장 먼저 실행)
    document.addEventListener('mousedown', handleGlobalMouseDown, { capture: true });
    document.addEventListener('mouseover', handleGlobalMouseOver, { capture: true });
    
    return () => {
      document.removeEventListener('mousedown', handleGlobalMouseDown, { capture: true });
      document.removeEventListener('mouseover', handleGlobalMouseOver, { capture: true });
    };
  }, []);

  // 드롭다운 토글 함수들 - 하나가 열릴 때 다른 것들 닫기
  const toggleYearDropdown = () => {
    // localStorage에서 최신 스크롤 위치 확인
    const saved = localStorage.getItem('scrollPosition');
    if (saved) {
      const savedNum = parseInt(saved, 10);
      if (savedNum > 0) {
        globalScrollPositionRef.current = savedNum;
      }
    }
    setIsYearDropdownOpen(!isYearDropdownOpen);
    setIsMonthDropdownOpen(false);
    setIsTeamDropdownOpen(false);
    setIsManagerDropdownOpen(false);
  };

  const toggleMonthDropdown = () => {
    // localStorage에서 최신 스크롤 위치 확인
    const saved = localStorage.getItem('scrollPosition');
    if (saved) {
      const savedNum = parseInt(saved, 10);
      if (savedNum > 0) {
        globalScrollPositionRef.current = savedNum;
      }
    }
    setIsMonthDropdownOpen(!isMonthDropdownOpen);
    setIsYearDropdownOpen(false);
    setIsTeamDropdownOpen(false);
    setIsManagerDropdownOpen(false);
  };

  const toggleTeamDropdown = () => {
    // localStorage에서 최신 스크롤 위치 확인
    const saved = localStorage.getItem('scrollPosition');
    if (saved) {
      const savedNum = parseInt(saved, 10);
      if (savedNum > 0) {
        globalScrollPositionRef.current = savedNum;
      }
    }
    setIsTeamDropdownOpen(!isTeamDropdownOpen);
    setIsYearDropdownOpen(false);
    setIsMonthDropdownOpen(false);
    setIsManagerDropdownOpen(false);
  };

  const toggleManagerDropdown = () => {
    // localStorage에서 최신 스크롤 위치 확인
    const saved = localStorage.getItem('scrollPosition');
    if (saved) {
      const savedNum = parseInt(saved, 10);
      if (savedNum > 0) {
        globalScrollPositionRef.current = savedNum;
      }
    }
    setIsManagerDropdownOpen(!isManagerDropdownOpen);
    setIsYearDropdownOpen(false);
    setIsMonthDropdownOpen(false);
    setIsTeamDropdownOpen(false);
  };

  // 필터 조작 여부 (사용자가 팀/담당자 필터를 한번이라도 조작했는지)
  const [hasFilterInteraction, setHasFilterInteraction] = useState(false);

  // 드롭다운 외부 클릭 시 닫기
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('.relative')) {
        setIsYearDropdownOpen(false);
        setIsMonthDropdownOpen(false);
        setIsTeamDropdownOpen(false);
        setIsManagerDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // 커스텀 다중 선택 컴포넌트
  const MultiSelectDropdown = ({ 
    label, 
    options, 
    selectedValues, 
    onSelectionChange, 
    isOpen, 
    onToggle,
    placeholder = "선택하세요"
  }: {
    label: string;
    options: { value: string; label: string }[];
    selectedValues: string[];
    onSelectionChange: (values: string[]) => void;
    isOpen: boolean;
    onToggle: () => void;
    placeholder?: string;
  }) => {
    const buttonRef = useRef<HTMLDivElement>(null);
    const scrollPositionRef = useRef<number>(0);
    const containerRef = useRef<HTMLDivElement>(null);
    const dropdownScrollRef = useRef<HTMLDivElement>(null);
    const dropdownScrollPositionRef = useRef<number>(0);
    
    // 컴포넌트 마운트 시 현재 스크롤 위치 저장
    useEffect(() => {
      const currentScroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
      if (currentScroll > 0 && scrollPositionRef.current === 0) {
        scrollPositionRef.current = currentScroll;
      }
      
      // 스크롤 이벤트 리스너로 지속적으로 스크롤 위치 추적 (드롭다운이 닫혀있을 때만)
      const handleScroll = () => {
        if (!isOpen) {
          const scroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
          if (scroll > 0) {
            scrollPositionRef.current = scroll;
          }
        }
      };
      
      window.addEventListener('scroll', handleScroll, { passive: true });
      return () => {
        window.removeEventListener('scroll', handleScroll);
      };
    }, [isOpen, label]);
    
    // 드롭다운 열림/닫힘에 따른 body 스크롤 고정 (margin-top 방식)
    useEffect(() => {
      if (isOpen) {
        // 드롭다운이 열릴 때 이전 내부 스크롤 위치 복원
        const dropdownScrollKey = `dropdownScroll_${label}`;
        const savedDropdownScroll = localStorage.getItem(dropdownScrollKey);
        const savedDropdownScrollNum = savedDropdownScroll ? parseInt(savedDropdownScroll, 10) : 0;
        
        // 약간의 지연 후 복원 (DOM 렌더링 대기)
        setTimeout(() => {
          if (dropdownScrollRef.current && savedDropdownScrollNum > 0) {
            dropdownScrollRef.current.scrollTop = savedDropdownScrollNum;
            dropdownScrollPositionRef.current = savedDropdownScrollNum;
          }
        }, 0);
        
        requestAnimationFrame(() => {
          if (dropdownScrollRef.current && savedDropdownScrollNum > 0) {
            dropdownScrollRef.current.scrollTop = savedDropdownScrollNum;
            dropdownScrollPositionRef.current = savedDropdownScrollNum;
          }
        });
        
        const scrollAtEffectStart = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
        
        // localStorage에서 저장된 스크롤 위치 확인 (가장 우선)
        const savedPageScroll = localStorage.getItem('scrollPosition');
        const savedPageScrollNum = savedPageScroll ? parseInt(savedPageScroll, 10) : 0;
        
        // localStorage에서 스크롤 위치 복원 (우선순위 1)
        if (savedPageScrollNum > 0) {
          scrollPositionRef.current = savedPageScrollNum;
        } else if (scrollPositionRef.current === 0) {
          // body의 실제 스크롤 위치 계산 (position: fixed로 인해 window.scrollY가 0일 수 있음)
          const bodyScrollTop = document.body.scrollTop || document.documentElement.scrollTop || 0;
          const computedTop = document.body.style.top ? parseInt(document.body.style.top.replace('px', '').replace('-', '')) || 0 : 0;
          const actualScroll = computedTop > 0 ? computedTop : scrollAtEffectStart;
          
          // 여러 소스 중 가장 큰 값 사용 (실제 스크롤 위치)
          const finalScroll = Math.max(actualScroll, savedPageScrollNum, scrollPositionRef.current);
          
          if (finalScroll > 0) {
            scrollPositionRef.current = finalScroll;
          }
        }
        
        // 모든 포커스 요소 blur (포커스 이동으로 인한 스크롤 방지)
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        
        // body 스크롤을 막고 position fixed 적용 (스크롤 위치가 있을 때만)
        if (scrollPositionRef.current > 0) {
          document.body.style.overflow = 'hidden';
          document.body.style.position = 'fixed';
          document.body.style.top = `-${scrollPositionRef.current}px`;
          document.body.style.width = '100%';
        }
        
        // 스크롤 위치 복원 함수
        const restoreScroll = () => {
          // localStorage에서 최신 값 확인
          const savedPage = localStorage.getItem('scrollPosition');
          const savedPageNum = savedPage ? parseInt(savedPage, 10) : 0;
          const targetScroll = savedPageNum > 0 ? savedPageNum : scrollPositionRef.current;
          
          if (targetScroll > 0) {
            // scrollPositionRef 업데이트
            if (savedPageNum > 0 && savedPageNum !== scrollPositionRef.current) {
              scrollPositionRef.current = savedPageNum;
            }
            
            // body가 position: fixed 상태라면 top 값 수정
            if (document.body.style.position === 'fixed') {
              const currentTop = document.body.style.top;
              const topValue = currentTop ? parseInt(currentTop.replace('px', '').replace('-', '')) || 0 : 0;
              if (Math.abs(topValue - targetScroll) > 1) {
                document.body.style.top = `-${targetScroll}px`;
              }
            } else {
              // position: fixed가 아니면 스크롤 복원
              const current = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
              if (Math.abs(current - targetScroll) > 1) {
                window.scrollTo(0, targetScroll);
                document.documentElement.scrollTop = targetScroll;
                document.body.scrollTop = targetScroll;
              }
            }
          }
        };
        
        // 즉시 복원
        restoreScroll();
        
        // 스크롤 이벤트를 완전히 차단하고 복원 (드롭다운 내부 스크롤은 허용)
        const preventScroll = (e: Event) => {
          const target = e.target as HTMLElement;
          // 드롭다운 내부에서 발생한 스크롤은 허용
          if (containerRef.current && containerRef.current.contains(target)) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          restoreScroll();
          return false;
        };
        
        // 스크롤 이벤트 리스너 추가 (드롭다운이 열려있는 동안 외부 스크롤 완전 차단)
        const handleScroll = () => {
          restoreScroll();
        };
        
        window.addEventListener('scroll', handleScroll, { passive: false, capture: true });
        window.addEventListener('wheel', preventScroll, { passive: false, capture: true });
        document.addEventListener('scroll', handleScroll, { passive: false, capture: true });
        
        // 여러 프레임에 걸쳐 복원
        requestAnimationFrame(() => {
          restoreScroll();
          requestAnimationFrame(() => {
            restoreScroll();
            requestAnimationFrame(() => {
              restoreScroll();
            });
          });
        });
        
        // 짧은 지연 후에도 복원
        [0, 1, 5, 10, 20, 50, 100, 200].forEach(delay => {
          setTimeout(restoreScroll, delay);
        });
        
        // 지속적으로 스크롤 위치 모니터링 및 복원 (5ms마다)
        const scrollInterval = setInterval(() => {
          const currentScroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
          if (scrollPositionRef.current > 0 && Math.abs(currentScroll - scrollPositionRef.current) > 1) {
            restoreScroll();
          }
        }, 5);
        
        return () => {
          clearInterval(scrollInterval);
          window.removeEventListener('scroll', handleScroll, { capture: true } as any);
          window.removeEventListener('wheel', preventScroll, { capture: true } as any);
          document.removeEventListener('scroll', handleScroll, { capture: true } as any);
        };
      }
      
      // 컴포넌트 언마운트 시 스타일 초기화 (드롭다운이 열려있을 때만)
      // 닫힐 때는 전역 useEffect에서 처리하므로 여기서는 아무것도 하지 않음
    }, [isOpen, label]);

    const handleOptionClick = (value: string, e?: React.MouseEvent) => {
      // 드롭다운 내부 스크롤 위치 복원 (여러 번 시도)
      const restoreDropdownScroll = () => {
        if (dropdownScrollRef.current && dropdownScrollPositionRef.current >= 0) {
          dropdownScrollRef.current.scrollTop = dropdownScrollPositionRef.current;
        }
      };
      
      // 즉시 복원
      restoreDropdownScroll();
      
      // 약간의 지연 후에도 복원 (React 리렌더링 대기)
      setTimeout(restoreDropdownScroll, 0);
      setTimeout(restoreDropdownScroll, 10);
      setTimeout(restoreDropdownScroll, 50);
      
      requestAnimationFrame(() => {
        restoreDropdownScroll();
        requestAnimationFrame(restoreDropdownScroll);
      });
      
      // localStorage에서도 복원 시도
      const dropdownScrollKey = `dropdownScroll_${label}`;
      const savedDropdownScroll = localStorage.getItem(dropdownScrollKey);
      const savedDropdownScrollNum = savedDropdownScroll ? parseInt(savedDropdownScroll, 10) : dropdownScrollPositionRef.current;
      if (savedDropdownScrollNum >= 0 && dropdownScrollRef.current) {
        setTimeout(() => {
          if (dropdownScrollRef.current) {
            dropdownScrollRef.current.scrollTop = savedDropdownScrollNum;
          }
        }, 0);
      }
      
      // 클릭 전에 스크롤 위치 저장 (localStorage에서 가져오기)
      const savedPageScroll = localStorage.getItem('scrollPosition');
      const savedPageScrollNum = savedPageScroll ? parseInt(savedPageScroll, 10) : scrollPositionRef.current;
      if (savedPageScrollNum > 0) {
        scrollPositionRef.current = savedPageScrollNum;
      }
      
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      
      // 스크롤 위치 복원 함수
      const restoreScrollPosition = () => {
        const targetScroll = scrollPositionRef.current;
        if (targetScroll > 0) {
          // body가 position: fixed 상태라면 top 값만 수정
          if (document.body.style.position === 'fixed') {
            const currentTop = document.body.style.top;
            const topValue = currentTop ? parseInt(currentTop.replace('px', '').replace('-', '')) || 0 : 0;
            if (Math.abs(topValue - targetScroll) > 1) {
              document.body.style.top = `-${targetScroll}px`;
            }
          } else {
            // position: fixed가 아니면 스크롤 복원
            const current = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
            if (Math.abs(current - targetScroll) > 1) {
              window.scrollTo(0, targetScroll);
              document.documentElement.scrollTop = targetScroll;
              document.body.scrollTop = targetScroll;
            }
          }
        }
      };
      
      // 클릭 전에 즉시 스크롤 위치 고정
      restoreScrollPosition();
      
      // 옵션 선택 처리
      if (selectedValues.includes(value)) {
        onSelectionChange(selectedValues.filter(v => v !== value));
      } else {
        onSelectionChange([...selectedValues, value]);
      }
      
      // 옵션 선택 후 스크롤 위치 복원 (여러 방법으로 시도)
      restoreScrollPosition();
      
      setTimeout(() => {
        restoreScrollPosition();
      }, 0);
      
      requestAnimationFrame(() => {
        restoreScrollPosition();
        requestAnimationFrame(() => {
          restoreScrollPosition();
        });
      });
    };

    const handleSelectAll = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (selectedValues.length === options.length) {
        // 모두 선택되어 있으면 모두 해제
        onSelectionChange([]);
      } else {
        // 모두 선택
        onSelectionChange(options.map(opt => opt.value));
      }
    };

    // 포인터 다운 시점에 스크롤 위치 저장 (가장 먼저!)
    const handlePointerDown = (e: React.PointerEvent) => {
      // localStorage에서 스크롤 위치 먼저 확인
      const saved = localStorage.getItem('scrollPosition');
      const savedNum = saved ? parseInt(saved, 10) : 0;
      const currentScroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
      
      if (!isOpen) {
        // localStorage에 저장된 값이 있으면 그것을 사용, 없으면 현재 스크롤 위치 사용
        const scrollToSave = savedNum > 0 ? savedNum : currentScroll;
        scrollPositionRef.current = scrollToSave;
        if (scrollToSave > 0) {
          localStorage.setItem('scrollPosition', scrollToSave.toString());
          
          // 스크롤 위치가 0보다 크면 즉시 스크롤 고정
          document.body.style.overflow = 'hidden';
          document.body.style.position = 'fixed';
          document.body.style.top = `-${scrollPositionRef.current}px`;
          document.body.style.width = '100%';
        }
      }
    };

    // 마우스 다운 시점에 스크롤 위치 저장 (클릭 전에!)
    const handleMouseDown = (e: React.MouseEvent) => {
      // localStorage에서 스크롤 위치 먼저 확인
      const saved = localStorage.getItem('scrollPosition');
      const savedNum = saved ? parseInt(saved, 10) : 0;
      const currentScroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
      
      if (!isOpen) {
        // localStorage에 저장된 값이 있으면 그것을 사용, 없으면 현재 스크롤 위치 사용
        const scrollToSave = savedNum > 0 ? savedNum : currentScroll;
        scrollPositionRef.current = scrollToSave;
        if (scrollToSave > 0) {
          localStorage.setItem('scrollPosition', scrollToSave.toString());
          
          // 스크롤 위치가 0보다 크면 즉시 스크롤 고정
          document.body.style.overflow = 'hidden';
          document.body.style.position = 'fixed';
          document.body.style.top = `-${scrollPositionRef.current}px`;
          document.body.style.width = '100%';
        }
      }
    };

    const handleToggle = (e: React.MouseEvent) => {
      e.preventDefault(); // 기본 클릭 동작 방지 (예: # 앵커 이동 방지)
      e.stopPropagation(); // 이벤트 버블링 중단
      e.nativeEvent.stopImmediatePropagation(); // 즉각적인 이벤트 전파 중단
      
      // 드롭다운이 열릴 때 (현재 닫혀있는 상태에서 열 때)
      if (!isOpen) {
        // localStorage에서 스크롤 위치 확인
        const saved = localStorage.getItem('scrollPosition');
        const savedNum = saved ? parseInt(saved, 10) : 0;
        const currentScroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
        const scrollToSave = savedNum > 0 ? savedNum : currentScroll;
        
        if (scrollToSave > 0) {
          scrollPositionRef.current = scrollToSave;
        }
        
        // 모든 포커스 요소 즉시 blur (포커스 이동으로 인한 스크롤 방지)
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        
        // body 스크롤을 즉시 막고 position fixed 적용
        if (scrollPositionRef.current > 0) {
          document.body.style.overflow = 'hidden';
          document.body.style.position = 'fixed';
          document.body.style.top = `-${scrollPositionRef.current}px`;
          document.body.style.width = '100%';
          
          // 스크롤 위치를 즉시 고정
          window.scrollTo(0, scrollPositionRef.current);
          document.documentElement.scrollTop = scrollPositionRef.current;
          document.body.scrollTop = scrollPositionRef.current;
        }
        
        // 스크롤 위치 복원 함수
        const restoreScroll = () => {
          if (scrollPositionRef.current > 0) {
            const current = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
            if (Math.abs(current - scrollPositionRef.current) > 1) {
              if (document.body.style.position === 'fixed') {
                const currentTop = document.body.style.top;
                const topValue = currentTop ? parseInt(currentTop.replace('px', '').replace('-', '')) || 0 : 0;
                if (Math.abs(topValue - scrollPositionRef.current) > 1) {
                  document.body.style.top = `-${scrollPositionRef.current}px`;
                }
              } else {
                window.scrollTo(0, scrollPositionRef.current);
                document.documentElement.scrollTop = scrollPositionRef.current;
                document.body.scrollTop = scrollPositionRef.current;
              }
            }
          }
        };
        
        // onToggle 호출 전에 한 번 더 복원
        restoreScroll();
        
        // onToggle 호출 (비동기로 처리하여 스크롤 고정 후 실행)
        setTimeout(() => {
          onToggle();
          
          // onToggle 호출 직후 즉시 스크롤 위치 복원
          restoreScroll();
          
          // 여러 프레임에 걸쳐 복원
          requestAnimationFrame(() => {
            restoreScroll();
            requestAnimationFrame(() => {
              restoreScroll();
              requestAnimationFrame(() => {
                restoreScroll();
              });
            });
          });
          
          // 짧은 지연 후에도 복원
          [0, 1, 5, 10, 20, 50, 100, 200, 500].forEach(delay => {
            setTimeout(restoreScroll, delay);
          });
        }, 0);
      } else {
        // 드롭다운이 닫힐 때
        const savedScroll = scrollPositionRef.current;
        
        onToggle(); // 부모 컴포넌트의 토글 함수 호출
        
        // 저장된 스크롤 위치로 복원
        if (savedScroll > 0) {
          window.scrollTo(0, savedScroll);
          document.documentElement.scrollTop = savedScroll;
          document.body.scrollTop = savedScroll;
        }
      }
    };

    return (
      <div className="flex items-center space-x-2">
        <label className="text-sm font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">
          {label}:
        </label>
        <div className="relative" ref={containerRef}>
          <div
            ref={buttonRef}
            role="button"
            onMouseEnter={() => {
              // 마우스가 버튼 위에 올라가면 스크롤 위치 저장 (클릭 전에!)
              const saved = localStorage.getItem('scrollPosition');
              const savedNum = saved ? parseInt(saved, 10) : 0;
              const currentScroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
              const scrollToSave = savedNum > 0 ? savedNum : currentScroll;
              if (scrollToSave > 0 && !isOpen) {
                scrollPositionRef.current = scrollToSave;
                localStorage.setItem('scrollPosition', scrollToSave.toString());
              }
            }}
            onPointerDown={handlePointerDown}
            onMouseDown={handleMouseDown}
            onClick={handleToggle}
            tabIndex={-1}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleToggle(e as any);
              }
            }}
            className="px-3 py-2 text-left bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-600 text-sm min-w-[120px] select-none"
            style={{ 
              userSelect: 'none', 
              WebkitUserSelect: 'none',
              outline: 'none'
            }}
          >
            <span className="block truncate">
              {selectedValues.length === 0 
                ? placeholder 
                : selectedValues.length === 1 
                  ? options.find(opt => opt.value === selectedValues[0])?.label
                  : `${selectedValues.length}개 선택됨`
              }
            </span>
            <span className="absolute inset-y-0 right-0 flex items-center pr-2 pointer-events-none">
              <svg
                className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </span>
          </div>
          
          {isOpen && (
            <div 
              ref={(el) => {
                containerRef.current = el;
                dropdownScrollRef.current = el;
                // 드롭다운이 열릴 때 현재 스크롤 위치 저장
                if (el && isOpen) {
                  dropdownScrollPositionRef.current = el.scrollTop;
                }
              }}
              className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-60 overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.preventDefault()}
              onFocus={(e) => {
                // 드롭다운 컨테이너에 포커스가 가면 blur
                if (e.target instanceof HTMLElement && e.target !== e.currentTarget) {
                  // 내부 요소에 포커스가 가는 것은 허용하되, 컨테이너 자체는 blur
                  return;
                }
                e.currentTarget.blur();
              }}
              onScroll={(e) => {
                // 드롭다운 내부 스크롤 위치 저장 (실시간)
                if (e.currentTarget instanceof HTMLElement) {
                  const scrollTop = e.currentTarget.scrollTop;
                  dropdownScrollPositionRef.current = scrollTop;
                  // localStorage에도 저장 (다음에 열릴 때 복원하기 위해)
                  const scrollKey = `dropdownScroll_${label}`;
                  localStorage.setItem(scrollKey, scrollTop.toString());
                }
              }}
              tabIndex={-1}
            >
              {/* 모두 선택 버튼 */}
              <div className="sticky top-0 bg-white dark:bg-gray-700  dark:border-gray-600 z-10">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    // 드롭다운 내부 스크롤 위치 저장
                    if (dropdownScrollRef.current) {
                      const scrollTop = dropdownScrollRef.current.scrollTop;
                      dropdownScrollPositionRef.current = scrollTop;
                      // localStorage에도 저장
                      const scrollKey = `dropdownScroll_${label}`;
                      localStorage.setItem(scrollKey, scrollTop.toString());
                    }
                    e.preventDefault();
                  }}
                  onClick={(e) => {
                    // 클릭 시 드롭다운 내부 스크롤 위치 복원 (여러 번 시도)
                    const restoreDropdownScroll = () => {
                      if (dropdownScrollRef.current && dropdownScrollPositionRef.current >= 0) {
                        dropdownScrollRef.current.scrollTop = dropdownScrollPositionRef.current;
                      }
                    };
                    
                    // 즉시 복원
                    restoreDropdownScroll();
                    
                    // 약간의 지연 후 복원
                    setTimeout(restoreDropdownScroll, 0);
                    setTimeout(restoreDropdownScroll, 10);
                    setTimeout(restoreDropdownScroll, 50);
                    
                    requestAnimationFrame(() => {
                      restoreDropdownScroll();
                      requestAnimationFrame(restoreDropdownScroll);
                    });
                    
                    // localStorage에서도 복원 시도
                    const dropdownScrollKey = `dropdownScroll_${label}`;
                    const savedDropdownScroll = localStorage.getItem(dropdownScrollKey);
                    const savedDropdownScrollNum = savedDropdownScroll ? parseInt(savedDropdownScroll, 10) : dropdownScrollPositionRef.current;
                    if (savedDropdownScrollNum >= 0 && dropdownScrollRef.current) {
                      setTimeout(() => {
                        if (dropdownScrollRef.current) {
                          dropdownScrollRef.current.scrollTop = savedDropdownScrollNum;
                        }
                      }, 0);
                    }
                    
                    handleSelectAll(e);
                  }}
                  onFocus={(e) => {
                    // 포커스 시 즉시 blur (스크롤 방지)
                    e.target.blur();
                  }}
                  tabIndex={-1}
                  className="w-full px-3 py-2 text-sm text-left  dark:text-gray-700 hover:bg-gray-100 dark:hover:bg-gray-600 font-medium"
                >
                  모두 선택
                </button>
              </div>
              
              {options.map((option) => (
                <div
                  key={option.value}
                  className={`px-3 py-2 text-sm cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 flex items-center ${
                    selectedValues.includes(option.value) 
                      ? 'bg-blue-50 dark:bg-blue-900 text-blue-700 dark:text-blue-300' 
                      : 'text-gray-900 dark:text-gray-200'
                  }`}
                  onMouseDown={(e) => {
                    // 마우스 다운 시 드롭다운 내부 스크롤 위치 저장
                    if (dropdownScrollRef.current) {
                      const scrollTop = dropdownScrollRef.current.scrollTop;
                      dropdownScrollPositionRef.current = scrollTop;
                      // localStorage에도 저장
                      const scrollKey = `dropdownScroll_${label}`;
                      localStorage.setItem(scrollKey, scrollTop.toString());
                    }
                    
                    // 페이지 스크롤 위치 저장
                    const savedPage = localStorage.getItem('scrollPosition');
                    const savedPageNum = savedPage ? parseInt(savedPage, 10) : 0;
                    const scroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
                    const scrollToSave = savedPageNum > 0 ? savedPageNum : scroll;
                    
                    if (scrollToSave > 0) {
                      scrollPositionRef.current = scrollToSave;
                      localStorage.setItem('scrollPosition', scrollToSave.toString());
                    }
                    
                    // 즉시 스크롤 고정
                    if (scrollPositionRef.current > 0 && document.body.style.position === 'fixed') {
                      document.body.style.top = `-${scrollPositionRef.current}px`;
                    }
                    
                    e.preventDefault();
                  }}
                  onClick={(e) => {
                    // 클릭 시 드롭다운 내부 스크롤 위치 복원 (여러 번 시도)
                    const restoreDropdownScroll = () => {
                      if (dropdownScrollRef.current && dropdownScrollPositionRef.current >= 0) {
                        dropdownScrollRef.current.scrollTop = dropdownScrollPositionRef.current;
                      }
                    };
                    
                    // 즉시 복원
                    restoreDropdownScroll();
                    
                    // 약간의 지연 후 복원 (React 리렌더링 대기)
                    setTimeout(restoreDropdownScroll, 0);
                    setTimeout(restoreDropdownScroll, 10);
                    setTimeout(restoreDropdownScroll, 50);
                    
                    requestAnimationFrame(() => {
                      restoreDropdownScroll();
                      requestAnimationFrame(restoreDropdownScroll);
                    });
                    
                    // localStorage에서도 복원 시도
                    const dropdownScrollKey = `dropdownScroll_${label}`;
                    const savedDropdownScroll = localStorage.getItem(dropdownScrollKey);
                    const savedDropdownScrollNum = savedDropdownScroll ? parseInt(savedDropdownScroll, 10) : dropdownScrollPositionRef.current;
                    if (savedDropdownScrollNum >= 0 && dropdownScrollRef.current) {
                      setTimeout(() => {
                        if (dropdownScrollRef.current) {
                          dropdownScrollRef.current.scrollTop = savedDropdownScrollNum;
                        }
                      }, 0);
                    }
                    
                    // 페이지 스크롤 위치 복원
                    const savedPage = localStorage.getItem('scrollPosition');
                    const savedPageNum = savedPage ? parseInt(savedPage, 10) : 0;
                    if (savedPageNum > 0) {
                      scrollPositionRef.current = savedPageNum;
                      if (document.body.style.position === 'fixed') {
                        document.body.style.top = `-${savedPageNum}px`;
                      }
                    }
                    
                    handleOptionClick(option.value, e);
                  }}
                  onFocus={(e) => {
                    // 포커스 시 즉시 blur (스크롤 방지)
                    if (e.target instanceof HTMLElement) {
                      e.target.blur();
                    }
                  }}
                  tabIndex={-1}
                >
                  <div className="flex items-center">
                    <div className={`w-4 h-4 border rounded mr-2 flex items-center justify-center ${
                      selectedValues.includes(option.value)
                        ? 'bg-blue-600 border-blue-600'
                        : 'border-gray-300 dark:border-gray-500'
                    }`}>
                      {selectedValues.includes(option.value) && (
                        <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                      )}
                    </div>
                    <span>{option.label}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };


  // 필터 초기화 함수
  const resetFilters = () => {
    setFilters({
      years: [],
      months: [],
      teams: [],
      managers: [],
    });
    setSearchTerm("");
    setHasFilterInteraction(false);
  };

  // 검색 텍스트 하이라이트 함수
  const highlightSearchTerm = (text: string, searchTerm: string) => {
    if (!searchTerm.trim()) return text;

    const regex = new RegExp(`(${searchTerm})`, "gi");
    const parts = text.split(regex);

    return parts.map((part, index) =>
      regex.test(part) ? (
        <span key={index} className="bg-yellow-200 text-yellow-900 font-medium">
          {part}
        </span>
      ) : (
        part
      )
    );
  };

  // 폼 초기화 함수
  const resetForm = () => {
    setFormData({
      customerType: "계약고객",
      courseType: "",
      course: "",
      institution: "",
      customerName: "",
      contact: "",
      education: "고등학교 졸업",
      region: "서울",
      subRegion: "도봉구",
      paymentDate: "",
      classStartDate: "",
      studentId: "",
      paymentAmount: "",
      subjectTheoryCount: 0,
      subjectFaceToFaceCount: 0,
      subjectPracticeCount: 0,
      inflowPath: "기타",
      notes: "",
    });
    setCalculatedCommission(null);
    setInstitutionSearchTerm("");
    setCourseTypeSearchTerm("");
    setCourseSearchTerm("");
    setRegionSearchTerm("");
    setSubRegionSearchTerm("");
  };

  // 자동완성을 위한 상태 변수들
  const [institutionSearchTerm, setInstitutionSearchTerm] = useState("");
  const [courseTypeSearchTerm, setCourseTypeSearchTerm] = useState("");
  const [courseSearchTerm, setCourseSearchTerm] = useState("");
  const [regionSearchTerm, setRegionSearchTerm] = useState("");
  const [subRegionSearchTerm, setSubRegionSearchTerm] = useState("");
  const [showInstitutionDropdown, setShowInstitutionDropdown] = useState(false);
  const [showCourseTypeDropdown, setShowCourseTypeDropdown] = useState(false);
  const [showCourseDropdown, setShowCourseDropdown] = useState(false);
  const [showRegionDropdown, setShowRegionDropdown] = useState(false);
  const [showSubRegionDropdown, setShowSubRegionDropdown] = useState(false);
  const [institutionSelectedIndex, setInstitutionSelectedIndex] = useState(-1);
  const [courseTypeSelectedIndex, setCourseTypeSelectedIndex] = useState(-1);
  const [courseSelectedIndex, setCourseSelectedIndex] = useState(-1);
  const [regionSelectedIndex, setRegionSelectedIndex] = useState(-1);
  const [subRegionSelectedIndex, setSubRegionSelectedIndex] = useState(-1);

  // 매출등록 폼 스크롤 인디케이터 상태
  const [showFormScrollIndicator, setShowFormScrollIndicator] = useState(false);

  // 매출등록 폼 스크롤 체크 함수
  const checkFormScroll = () => {
    const formContainer = document.querySelector(".form-container");
    if (formContainer) {
      const hasScroll = formContainer.scrollHeight > formContainer.clientHeight;
      setShowFormScrollIndicator(
        hasScroll &&
          formContainer.scrollTop <
            formContainer.scrollHeight - formContainer.clientHeight - 50
      );
    }
  };

  // 매출등록 폼 스크롤 체크
  useEffect(() => {
    checkFormScroll();
    const interval = setInterval(checkFormScroll, 500);

    const formContainer = document.querySelector(".form-container");
    if (formContainer) {
      formContainer.addEventListener("scroll", checkFormScroll);
    }

    return () => {
      clearInterval(interval);
      if (formContainer) {
        formContainer.removeEventListener("scroll", checkFormScroll);
      }
    };
  }, []);

  // 권한별 수정/삭제 가능 여부 체크 함수
  const canEditOrDelete = (item: CRMData) => {
    if (!user) return false;
    
    // 마스터 어드민 - 모든 데이터 수정/삭제 가능 (과거 데이터 포함)
    if (userPermission === 'master_admin') {
      return true;
    }
    
    // 본부장 - 현재 년월 데이터만 수정/삭제 가능
    if (userPermission === 'branch_manager') {
      if (isPastMonth(item)) {
        return false;
      }
      return true;
    }
    
    // 팀장, 사원, 프리랜서 - 현재 년월 데이터만 개인 데이터 수정/삭제 가능
    if (userPermission === 'team_leader' || userPermission === 'employee' || userPermission === 'freelancer') {
      // 현재 년월이 지나간 데이터는 수정/삭제 불가
      if (isPastMonth(item)) {
        return false;
      }
      return item.manager === user.name;
    }
    
    // 기본적으로 현재 년월 데이터만 자신의 것 수정/삭제 가능
    if (isPastMonth(item)) {
      return false;
    }
    return item.manager === user.name;
  };

  // 권한 확인을 위한 상태
  const [userPermission, setUserPermission] = useState<string | null>(null);

  // 현재 년월이 지나간 데이터인지 확인
  const isPastMonth = (item: CRMData) => {
    const currentDate = new Date();
    const currentYear = currentDate.getFullYear();
    const currentMonth = currentDate.getMonth() + 1; // getMonth()는 0부터 시작
    
    const itemDate = new Date(item.registrationDate);
    const itemYear = itemDate.getFullYear();
    const itemMonth = itemDate.getMonth() + 1;
    
    // 년도가 다르면 년도 비교
    if (itemYear < currentYear) return true;
    if (itemYear > currentYear) return false;
    
    // 같은 년도면 월 비교
    return itemMonth < currentMonth;
  };

  // 선택된 항목들 중 수정/삭제 가능한 항목들 필터링
  const getEditableItems = () => {
    return selectedItems.filter(itemId => {
      const item = filteredData.find(data => data.id === itemId);
      return item ? canEditOrDelete(item) : false;
    });
  };

  // 사용자 권한 확인
  useEffect(() => {
    const checkUserPermission = async () => {
      if (!user?.id) return;
      
      try {
        const { data: permissionData } = await supabase
          .from('user_permissions')
          .select('permission_type')
          .eq('user_id', user.id)
          .single();
        
        setUserPermission(permissionData?.permission_type || null);
        
      } catch (error) {
        console.error('Permission check error:', error);
      }
    };
    
    checkUserPermission();
  }, [user?.id]);

  // 필터링된 데이터 계산 (기본은 자신의 매출, 필터 적용 시 권한별 소스)
  const getFilteredDataSource = () => {
    if (!user) return crmData;
    
    // master_admin과 유현모는 항상 전체 데이터 사용
    if (user.is_super_admin || user.name === "유현모") {
      // 필터가 적용된 경우 전체 데이터에서 필터링
      if (hasFilterInteraction || filters.years.length > 0 || filters.months.length > 0 || filters.teams.length > 0 || filters.managers.length > 0) {
        return allCrmData;
      }
      // 필터가 없으면 기본 데이터 사용 (이미 전체 데이터로 설정됨)
      return crmData;
    }
    
    // 필터가 적용된 경우(또는 조작 후 전체로 되돌린 경우) 권한별 소스 사용
    if (hasFilterInteraction || filters.years.length > 0 || filters.months.length > 0 || filters.teams.length > 0 || filters.managers.length > 0) {
      // 권한 체크를 위해 user_permissions 테이블의 권한 사용 (기본값 처리)
      if (userPermission === 'master_admin') {
        // Master Admin - 전체 데이터에서 필터링
        return allCrmData;
      } else if (userPermission === 'branch_manager') {
        // Branch Manager - 같은 지점(branch) 데이터만 필터링
        return allCrmData.filter(item => item.branch === user.branch);
      } else if (userPermission === 'team_leader' && user.team) {
        // Team Leader - 팀 내 데이터에서 필터링 (필터 사용 시에만)
        return allCrmData.filter(item => 
          item.team === user.team && item.branch === user.branch
        );
      } else {
        // Employee, Freelancer 또는 권한 로딩 중 - 자신의 매출에서 필터링
        return allCrmData.filter(item => item.manager === user.name);
      }
    }
    
    // 필터가 없으면 기본 데이터 사용 (자신의 매출)
    return crmData;
  };
  
  const filteredDataSource = getFilteredDataSource();
  const filteredData = filteredDataSource.filter((item) => {
    // 검색 필터링
    const normalizeContact = (contact: string) => contact.replace(/[-\s]/g, "");
    const normalizeSearchTerm = searchTerm.replace(/[-\s]/g, "");

    const searchMatch =
      searchTerm === "" ||
      item.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      normalizeContact(item.contact).includes(normalizeSearchTerm) ||
      item.institution
        .replace(/\s+/g, "")
        .toLowerCase()
        .includes(searchTerm.toLowerCase()) ||
      item.manager.toLowerCase().includes(searchTerm.toLowerCase());

    // 날짜 필터링 - 결제일자 기준으로 변경
    const paymentDate = new Date(item.paymentDate);
    const itemYear = paymentDate.getFullYear().toString();
    const itemMonth = paymentDate.getMonth() + 1;

    // 연도 필터링 (다중 선택)
    const yearMatch = filters.years.length === 0 || filters.years.includes(itemYear);
    
    // 월 필터링 (다중 선택)
    const monthMatch = filters.months.length === 0 || filters.months.includes(itemMonth.toString());

    // 팀 필터링 (다중 선택)
    const teamMatch = filters.teams.length === 0 || filters.teams.includes(item.team);
    
    // 담당자 필터링 (다중 선택)
    const managerMatch = filters.managers.length === 0 || filters.managers.includes(item.manager);

    return searchMatch && yearMatch && monthMatch && teamMatch && managerMatch;
  });

  // 권한에 따른 매출 정보를 위한 상태
  const [personalSummaryData, setPersonalSummaryData] = useState({
    personalCommission: 0,
    personalSales: 0,
    personalCount: 0,
    teamCommission: 0,
    teamSales: 0,
    teamCount: 0,
    showTeamData: false,
  });

  // 권한에 따른 매출 계산
  useEffect(() => {
    const calculateSummaryData = async () => {
      if (!user) {
        setPersonalSummaryData({
          personalCommission: 0,
          personalSales: 0,
          personalCount: 0,
          teamCommission: 0,
          teamSales: 0,
          teamCount: 0,
          showTeamData: false,
        });
        return;
      }

      try {
        const permissionManager = new PermissionManager();
        const dataAccess = await permissionManager.getUserDataAccessPermission(user);
        
        // 권한 정보는 userPermission 상태로 관리
        
        // 현재 필터링된 데이터 기준으로 매출 계산
        const currentData = hasFilterInteraction ? getFilteredDataSource() : crmData;
        
        // 개인 매출 (모든 사용자 공통)
        const personalData = currentData.filter((item) => item.manager === user.name);
        const personalCommission = personalData.reduce((sum, item) => sum + (item.commission || 0), 0);
        const personalSales = personalData.reduce((sum, item) => sum + (item.paymentAmount || 0), 0);
        const personalCount = personalData.length;

        let teamData: CRMData[] = [];
        let showTeamData = false;

        if (dataAccess.canViewAll) {
          // Master Admin - 전체 데이터
          teamData = currentData;
          showTeamData = true;
        } else if (dataAccess.canViewBranch) {
          // Branch Manager - 같은 지점(branch) 데이터만 표시
          teamData = currentData.filter(item => item.branch === user.branch);
          showTeamData = true;
        } else {
          // Team Leader, Employee, Freelancer - 자신의 매출만 표시
          teamData = personalData;
          showTeamData = false; // 개인 매출과 동일하므로 별도 표시하지 않음
        }

        const teamCommission = teamData.reduce((sum, item) => sum + (item.commission || 0), 0);
        const teamSales = teamData.reduce((sum, item) => sum + (item.paymentAmount || 0), 0);
        const teamCount = teamData.length;

        setPersonalSummaryData({
          personalCommission,
          personalSales,
          personalCount,
          teamCommission,
          teamSales,
          teamCount,
          showTeamData,
        });
      } catch (error) {
        logger.error("권한 기반 매출 계산 오류:", error);
        // 오류 시 개인 데이터만 표시
        const personalData = crmData.filter((item) => item.manager === user.name);
        setPersonalSummaryData({
          personalCommission: personalData.reduce((sum, item) => sum + (item.commission || 0), 0),
          personalSales: personalData.reduce((sum, item) => sum + (item.paymentAmount || 0), 0),
          personalCount: personalData.length,
          teamCommission: 0,
          teamSales: 0,
          teamCount: 0,
          showTeamData: false,
        });
      }
    };

    calculateSummaryData();
  }, [crmData, user, filters.years, filters.months, filters.teams, filters.managers, hasFilterInteraction]);

  // 총 수당과 매출 계산 (필터링된 데이터 기준)
  const summaryData = useMemo(() => {
    const totalCommission = filteredData.reduce(
      (sum, item) => sum + (item.commission || 0),
      0
    );
    const totalSales = filteredData.reduce(
      (sum, item) => sum + (item.paymentAmount || 0),
      0
    );
    const totalCount = filteredData.length;

    return {
      totalCommission,
      totalSales,
      totalCount,
    };
  }, [filteredData]);

  // 페이지네이션된 데이터
  const paginatedData = filteredData.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const totalPages = Math.ceil(filteredData.length / pageSize);

  // 페이지네이션된 데이터 표시
  const displayData = paginatedData;

  // 페이지 변경 시 첫 페이지로 이동
  useEffect(() => {
    setCurrentPage(1);
  }, [pageSize, searchTerm, filters.years, filters.months, filters.teams, filters.managers]);

  // 모든 드롭다운이 닫혔는지 확인하고 body 스타일 복원
  useEffect(() => {
    const allClosed = !isYearDropdownOpen && !isMonthDropdownOpen && !isTeamDropdownOpen && !isManagerDropdownOpen;
    
    if (allClosed) {
      // 모든 드롭다운이 닫혔을 때만 body 스타일 복원
      const saved = localStorage.getItem('scrollPosition');
      const savedScrollNum = saved ? parseInt(saved, 10) : 0;
      
      // body 스타일 복원
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      
      // 저장된 스크롤 위치로 복원
      if (savedScrollNum > 0) {
        const restoreScroll = () => {
          window.scrollTo(0, savedScrollNum);
          document.documentElement.scrollTop = savedScrollNum;
          document.body.scrollTop = savedScrollNum;
        };
        
        // 여러 방법으로 복원 시도
        restoreScroll();
        
        // 약간의 지연 후에도 복원 (브라우저 렌더링 대기)
        setTimeout(restoreScroll, 0);
        setTimeout(restoreScroll, 10);
        setTimeout(restoreScroll, 50);
        setTimeout(restoreScroll, 100);
        
        requestAnimationFrame(() => {
          restoreScroll();
          requestAnimationFrame(() => {
            restoreScroll();
          });
        });
      }
    } else {
      // 드롭다운이 하나라도 열려있으면 body 스타일은 각 드롭다운의 useEffect에서 관리
      // 여기서는 아무것도 하지 않음
    }
  }, [isYearDropdownOpen, isMonthDropdownOpen, isTeamDropdownOpen, isManagerDropdownOpen]);
  
  // 필터 변경 후 스크롤 위치 복원 (드롭다운이 닫혀있을 때만)
  useEffect(() => {
    const allClosed = !isYearDropdownOpen && !isMonthDropdownOpen && !isTeamDropdownOpen && !isManagerDropdownOpen;
    
    if (allClosed) {
      const savedScroll = localStorage.getItem('scrollPosition');
      const savedScrollNum = savedScroll ? parseInt(savedScroll, 10) : 0;
      
      if (savedScrollNum > 0) {
        // 필터 변경 후 약간의 지연을 두고 스크롤 복원 (리렌더링 완료 후)
        const restoreScroll = () => {
          window.scrollTo(0, savedScrollNum);
          document.documentElement.scrollTop = savedScrollNum;
          document.body.scrollTop = savedScrollNum;
        };
        
        // 즉시 복원
        restoreScroll();
        
        // 여러 프레임에 걸쳐 복원
        requestAnimationFrame(() => {
          restoreScroll();
          requestAnimationFrame(() => {
            restoreScroll();
          });
        });
        
        // 짧은 지연 후에도 복원
        setTimeout(restoreScroll, 0);
        setTimeout(restoreScroll, 10);
        setTimeout(restoreScroll, 50);
        setTimeout(restoreScroll, 100);
      }
    }
  }, [filters.years, filters.months, filters.teams, filters.managers, searchTerm, isYearDropdownOpen, isMonthDropdownOpen, isTeamDropdownOpen, isManagerDropdownOpen]);

  // 전체선택 기능 (권한이 있는 항목만 선택)
  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      const editableItems = displayData.filter(item => canEditOrDelete(item));
      setSelectedItems(editableItems.map((item) => item.id));
      setSelectAll(true);
    } else {
      setSelectedItems([]);
      setSelectAll(false);
    }
  };

  // 개별 선택 기능
  const handleItemSelect = (itemId: string, checked: boolean) => {
    if (checked) {
      setSelectedItems([...selectedItems, itemId]);
    } else {
      setSelectedItems(selectedItems.filter((id) => id !== itemId));
      setSelectAll(false);
    }
  };

  // 팀 변경 시 담당자 필터 초기화
  useEffect(() => {
    if (filters.teams.length === 0) {
      setFilters(prev => ({ ...prev, managers: [] }));
    }
  }, [filters.teams]);

  // 자동완성 필터링 함수들
  const getFilteredInstitutions = () => {
    // 과정분류가 선택된 경우 해당 과정분류에 맞는 기관만 표시
    let availableInstitutions = institutionList;
    if (formData.courseType) {
      availableInstitutions = getInstitutionsByCourseType(formData.courseType);
    }
    
    // 제외할 기관 목록
    const excludedInstitutions = ["드림미용", "드림원격", "드림한국어"];
    availableInstitutions = availableInstitutions.filter(
      (institution) => !excludedInstitutions.includes(institution)
    );
    
    // 최상단에 표시할 기관 목록
    const priorityInstitutions = ["서사평", "올티칭", "이젠에듀", "해밀", "이젠문헌정보", "이젠대면" ];
    
    // 검색어가 있는 경우 필터링
    if (institutionSearchTerm) {
      availableInstitutions = availableInstitutions.filter((institution) =>
        institution.toLowerCase().includes(institutionSearchTerm.toLowerCase())
      );
    }
    
    // 최상단 기관과 나머지 기관 분리
    const priorityList = availableInstitutions.filter((inst) =>
      priorityInstitutions.includes(inst)
    );
    const otherList = availableInstitutions.filter(
      (inst) => !priorityInstitutions.includes(inst)
    );
    
    // 최상단 기관을 우선순위 순서로 정렬
    const sortedPriorityList = priorityInstitutions.filter((inst) =>
      priorityList.includes(inst)
    );
    
    // 최상단 기관 + 나머지 기관 순서로 반환
    return [...sortedPriorityList, ...otherList];
  };

  const getFilteredCourseTypes = () => {
    const allCourseTypes = getAllCourseTypes();
    if (!courseTypeSearchTerm) return allCourseTypes;
    return allCourseTypes.filter((courseType) =>
      courseType.toLowerCase().includes(courseTypeSearchTerm.toLowerCase())
    );
  };

  const getFilteredCourses = () => {
    const allCourses = getCoursesByCourseType(
      formData.courseType,
      formData.institution
    );
    if (!courseSearchTerm) return allCourses;
    return allCourses.filter((course) =>
      course.toLowerCase().includes(courseSearchTerm.toLowerCase())
    );
  };

  // 키보드 이벤트 핸들러들
  const handleInstitutionKeyDown = (e: React.KeyboardEvent) => {
    if (!showInstitutionDropdown) return;

    const filteredInstitutions = getFilteredInstitutions();

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setInstitutionSelectedIndex((prev) =>
          prev < filteredInstitutions.length - 1 ? prev + 1 : 0
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setInstitutionSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredInstitutions.length - 1
        );
        break;
      case "Enter":
        e.preventDefault();
        if (
          institutionSelectedIndex >= 0 &&
          institutionSelectedIndex < filteredInstitutions.length
        ) {
          const selectedInstitution =
            filteredInstitutions[institutionSelectedIndex];
          
          // 특정 기관인 경우 세부과정도 자동으로 설정
          const specialInstitutions = [
            "뉴엠경찰",
            "뉴엠소방",
            "뉴엠 전기",
            "뉴엠전기",
            "뉴엠 한국어",
            "뉴엠한국어",
            "드림미용",
            "드림한국어",
          ];
          
          const shouldSetCourse = specialInstitutions.includes(selectedInstitution);

          setFormData({
            ...formData,
            institution: selectedInstitution,
            courseType: "",
            course: shouldSetCourse ? selectedInstitution : "",
          });
          setCourseTypeSearchTerm("");
          setCourseSearchTerm(shouldSetCourse ? selectedInstitution : "");
          setInstitutionSearchTerm(selectedInstitution);
          setShowInstitutionDropdown(false);
          setInstitutionSelectedIndex(-1);
        }
        break;
      case "Escape":
        setShowInstitutionDropdown(false);
        setInstitutionSelectedIndex(-1);
        break;
    }
  };

  const handleCourseTypeKeyDown = (e: React.KeyboardEvent) => {
    if (!showCourseTypeDropdown) return;

    const filteredCourseTypes = getFilteredCourseTypes();

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setCourseTypeSelectedIndex((prev) =>
          prev < filteredCourseTypes.length - 1 ? prev + 1 : 0
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setCourseTypeSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredCourseTypes.length - 1
        );
        break;
      case "Enter":
        e.preventDefault();
        if (
          courseTypeSelectedIndex >= 0 &&
          courseTypeSelectedIndex < filteredCourseTypes.length
        ) {
          const selectedCourseType =
            filteredCourseTypes[courseTypeSelectedIndex];

          setFormData({
            ...formData,
            courseType: selectedCourseType,
            course: "",
          });
          setCourseSearchTerm("");
          setCourseTypeSearchTerm(selectedCourseType);
          setShowCourseTypeDropdown(false);
          setCourseTypeSelectedIndex(-1);
        }
        break;
      case "Escape":
        setShowCourseTypeDropdown(false);
        setCourseTypeSelectedIndex(-1);
        break;
    }
  };

  const handleCourseKeyDown = (e: React.KeyboardEvent) => {
    if (!showCourseDropdown) return;

    const filteredCourses = getFilteredCourses();

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setCourseSelectedIndex((prev) =>
          prev < filteredCourses.length - 1 ? prev + 1 : 0
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setCourseSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredCourses.length - 1
        );
        break;
      case "Enter":
        e.preventDefault();
        if (
          courseSelectedIndex >= 0 &&
          courseSelectedIndex < filteredCourses.length
        ) {
          const selectedCourse = filteredCourses[courseSelectedIndex];

          setFormData({
            ...formData,
            course: selectedCourse,
          });
          setCourseSearchTerm(selectedCourse);
          setShowCourseDropdown(false);
          setCourseSelectedIndex(-1);
        }
        break;
      case "Escape":
        setShowCourseDropdown(false);
        setCourseSelectedIndex(-1);
        break;
    }
  };

  // 지역 자동완성 키보드 이벤트 핸들러
  const handleRegionKeyDown = (e: React.KeyboardEvent) => {
    const filteredRegions = getFilteredRegions();
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setRegionSelectedIndex((prev) =>
          prev < filteredRegions.length - 1 ? prev + 1 : 0
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setRegionSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredRegions.length - 1
        );
        break;
      case "Enter":
        e.preventDefault();
        if (
          regionSelectedIndex >= 0 &&
          regionSelectedIndex < filteredRegions.length
        ) {
          const selectedRegion = filteredRegions[regionSelectedIndex];
          setFormData({
            ...formData,
            region: selectedRegion,
            subRegion: "", // 지역이 바뀌면 세부지역 초기화
          });
          setRegionSearchTerm(selectedRegion);
          setSubRegionSearchTerm("");
          setShowRegionDropdown(false);
          setRegionSelectedIndex(-1);
        }
        break;
      case "Escape":
        setShowRegionDropdown(false);
        setRegionSelectedIndex(-1);
        break;
    }
  };

  // 세부지역 자동완성 키보드 이벤트 핸들러
  const handleSubRegionKeyDown = (e: React.KeyboardEvent) => {
    const filteredSubRegions = getFilteredSubRegions();
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setSubRegionSelectedIndex((prev) =>
          prev < filteredSubRegions.length - 1 ? prev + 1 : 0
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setSubRegionSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredSubRegions.length - 1
        );
        break;
      case "Enter":
        e.preventDefault();
        if (
          subRegionSelectedIndex >= 0 &&
          subRegionSelectedIndex < filteredSubRegions.length
        ) {
          const selectedSubRegion = filteredSubRegions[subRegionSelectedIndex];
          setFormData({
            ...formData,
            subRegion: selectedSubRegion,
          });
          setSubRegionSearchTerm(selectedSubRegion);
          setShowSubRegionDropdown(false);
          setSubRegionSelectedIndex(-1);
        }
        break;
      case "Escape":
        setShowSubRegionDropdown(false);
        setSubRegionSelectedIndex(-1);
        break;
    }
  };

  // 데이터베이스에서 CRM 데이터 가져오기 (권한 시스템 적용)
  const fetchCRMData = useCallback(async () => {
    if (!user?.name) return;

    try {
      // 모든 CRM 데이터를 먼저 가져온 후 권한에 따라 필터링
      const { data, error } = await supabase
        .from("customers")
        .select("*")
        .eq("customer_type", "계약고객") // CRM에서는 계약고객만 표시
        .order("created_at", { ascending: false });

      if (error) {
        logger.error("CRM 데이터 가져오기 오류:", error);
        return;
      }

      // 데이터베이스 형식을 프론트엔드 형식으로 변환
      const convertedData: CRMData[] =
        data?.map((item) => ({
          id: item.id,
          branch: item.branch,
          team: item.team,
          manager: item.manager,
          customerType: item.customer_type || "계약고객",
          courseType: item.course_type,
          course: item.detail_course || "",
          institution: item.institution,
          customerName: item.customer_name,
          contact: item.contact,
          education: item.education,
          region: item.region,
          subRegion: item.sub_region || "",
          status: item.status,
          registrationDate: item.created_at?.split("T")[0] || "",
          lastContactDate: item.updated_at?.split("T")[0] || "",
          paymentDate: item.payment_date || "",
          classStartDate: item.class_start_date || "",
          studentId: item.student_id || "",
          paymentAmount: item.payment_amount || 0,
          commission: item.commission || 0,
          // 학점은행제 계약고객용 필드들
          subjectTheoryCount: item.subject_theory_count || 0,
          subjectFaceToFaceCount: item.subject_face_to_face_count || 0,
          subjectPracticeCount: item.subject_practice_count || 0,
          inflowPath: item.inflow_path || "기타",
          // 환불 상태
          refund_status: item.refund_status || "none",
          // 수정요청 상태
          modification_request: item.modification_request || "none",
          // 기타사항/특이사항
          notes: item.notes || "",
        })) || [];

      // 전체 데이터 저장
      setAllCrmData(convertedData);

      // 권한에 따라 기본 표시 데이터 결정
      let defaultData = convertedData;
      if (user) {
        // master_admin과 유현모는 전체 데이터 표시
        if (user.is_super_admin || user.name === "유현모") {
          defaultData = convertedData;
        } else {
          // 권한 확인을 위해 user_permissions 테이블에서 직접 확인
          try {
            const { data: permissionData } = await supabase
              .from('user_permissions')
              .select('permission_type')
              .eq('user_id', user.id)
              .single();
            
            const permission = permissionData?.permission_type;
            
            if (permission === 'master_admin') {
              // Master Admin - 전체 데이터 표시
              defaultData = convertedData;
            } else if (permission === 'branch_manager') {
              // Branch Manager - 자신의 매출만 표시 (매출 등록 필요)
              defaultData = convertedData.filter(item => item.manager === user.name);
            } else if (permission === 'team_leader' && user.team) {
              // Team Leader - 자신의 매출만 표시 (매출 등록 필요)
              defaultData = convertedData.filter(item => item.manager === user.name);
            } else {
              // Employee, Freelancer - 자신이 등록한 매출만 표시
              defaultData = convertedData.filter(item => item.manager === user.name);
            }
          } catch (error) {
            // 권한 확인 실패 시 기본적으로 자신의 매출만 표시
            defaultData = convertedData.filter(item => item.manager === user.name);
          }
        }
      }
      
      setCrmData(defaultData);

      logger.log(`데이터 로드 완료: 전체 ${convertedData.length}건 / 기본표시 ${defaultData.length}건`);
    } catch (error) {
      logger.error("CRM 데이터 가져오기 오류:", error);
    }
  }, [user?.name]);

  // 등록/수정 처리
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.name || isSubmitting) return;

    setIsSubmitting(true);

    try {
      // 수정 모드인 경우
      if (editingItem) {
        await handleUpdate(editingItem);
        return;
      }

      // 등록 모드인 경우
      const paymentAmountNum =
        parseInt(formData.paymentAmount.replace(/,/g, "")) || 0;

      // 과목 수 계산
      const totalSubjects = Math.min(
        formData.subjectTheoryCount +
          formData.subjectFaceToFaceCount +
          formData.subjectPracticeCount,
        8
      );

      // 데이터베이스에서 기관별 금액 규칙 검증
      const validation = await validatePaymentAmount(
        formData.institution,
        paymentAmountNum,
        totalSubjects
      );

      if (!validation.isValid) {
        alert(validation.message);
        return;
      }

      const { data, error } = await supabase.from("customers").insert([
        {
          branch: user.branch || "",
          team: user.team || "",
          manager: user.name,
          customer_type: "계약고객",
          course_type: formData.courseType?.trim() || "학점은행제",
          detail_course: formData.course?.trim() || "미지정",
          institution: formData.institution?.trim() || "미지정",
          customer_name: formData.customerName?.trim() || "미지정",
          contact: formData.contact?.trim() || "",
          education: formData.education?.trim() || "미지정",
          region: formData.region?.trim() || "미지정",
          sub_region: formData.subRegion?.trim() || null,
          payment_date: formData.paymentDate || null,
          class_start_date: formData.classStartDate || null,
          student_id: formData.studentId?.trim() || null,
          payment_amount: paymentAmountNum,
          commission: calculatedCommission || 0,
          subject_theory_count: formData.subjectTheoryCount,
          subject_face_to_face_count: formData.subjectFaceToFaceCount,
          subject_practice_count: formData.subjectPracticeCount,
          inflow_path: formData.inflowPath?.trim() || "기타",
          notes: formData.notes?.trim() || null,
        },
      ]).select("*");

      if (error) {
        logger.error("등록 오류:", error);
        logger.error("오류 상세:", JSON.stringify(error, null, 2));
        alert(`등록 중 오류가 발생했습니다: ${error.message}`);
        return;
      }

      // 로그 기록
      if (data && data.length > 0) {
        const newCustomer = data[0];
        await logCustomerCreate(
          newCustomer.id,
          newCustomer,
          user.id,
          user.name,
          user.branch,
          user.team
        );
      }

      alert("고객이 성공적으로 등록되었습니다.");

      // 폼 초기화
      setFormData({
        customerType: "계약고객",
        courseType: "",
        course: "",
        institution: "",
        customerName: "",
        contact: "",
        education: "고등학교 졸업",
        region: "서울",
        subRegion: "도봉구",
        paymentDate: "",
        classStartDate: "",
        studentId: "",
        paymentAmount: "",
        subjectTheoryCount: 0,
        subjectFaceToFaceCount: 0,
        subjectPracticeCount: 0,
        inflowPath: "기타",
        notes: "",
      });

      // 자동완성 검색어 초기화
      setInstitutionSearchTerm("");
      setCourseTypeSearchTerm("");
      setCourseSearchTerm("");
      setRegionSearchTerm("서울");
      setSubRegionSearchTerm("도봉구");
      setShowInstitutionDropdown(false);
      setShowCourseTypeDropdown(false);
      setShowCourseDropdown(false);
      setShowRegionDropdown(false);
      setShowSubRegionDropdown(false);

      // 데이터 새로고침
      fetchCRMData();
    } catch (error) {
      logger.error("등록 오류:", error);
      alert("등록 중 오류가 발생했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // 수정 처리
  const handleUpdate = async (itemId: string) => {
    if (!user?.name) return;

    try {
      const paymentAmountNum =
        parseInt(formData.paymentAmount.replace(/,/g, "")) || 0;

      const totalSubjects = Math.min(
        formData.subjectTheoryCount +
          formData.subjectFaceToFaceCount +
          formData.subjectPracticeCount,
        8
      );

      const validation = await validatePaymentAmount(
        formData.institution,
        paymentAmountNum,
        totalSubjects
      );

      if (!validation.isValid) {
        alert(validation.message);
        return;
      }

      const { data: oldData } = await supabase
        .from("customers")
        .select("*")
        .eq("id", itemId)
        .single();

      const newData = {
        course_type: formData.courseType?.trim() || "학점은행제",
        detail_course: formData.course?.trim() || "미지정",
        institution: formData.institution?.trim() || "미지정",
        customer_name: formData.customerName?.trim() || "미지정",
        contact: formData.contact?.trim() || "",
        education: formData.education?.trim() || "미지정",
        region: formData.region?.trim() || "미지정",
        sub_region: formData.subRegion?.trim() || null,
        payment_date: formData.paymentDate || null,
        class_start_date: formData.classStartDate || null,
        student_id: formData.studentId?.trim() || null,
        payment_amount: paymentAmountNum,
        commission: calculatedCommission || 0,
        subject_theory_count: formData.subjectTheoryCount,
        subject_face_to_face_count: formData.subjectFaceToFaceCount,
        subject_practice_count: formData.subjectPracticeCount,
        inflow_path: formData.inflowPath?.trim() || "기타",
        notes: formData.notes?.trim() || null,
      };

      const { error } = await supabase
        .from("customers")
        .update(newData)
        .eq("id", itemId);

      if (error) {
        logger.error("수정 오류:", error);
        alert("수정 중 오류가 발생했습니다.");
        return;
      }

      // 로그 기록
      if (oldData) {
        await logCustomerUpdate(
          itemId,
          oldData,
          newData,
          user.id,
          user.name,
          user.branch,
          user.team
        );
      }

      alert("고객 정보가 성공적으로 수정되었습니다.");

      // 폼 초기화
      setFormData({
        customerType: "계약고객",
        courseType: "",
        course: "",
        institution: "",
        customerName: "",
        contact: "",
        education: "고등학교 졸업",
        region: "서울",
        subRegion: "도봉구",
        paymentDate: "",
        classStartDate: "",
        studentId: "",
        paymentAmount: "",
        subjectTheoryCount: 0,
        subjectFaceToFaceCount: 0,
        subjectPracticeCount: 0,
        inflowPath: "기타",
        notes: "",
      });

      // 자동완성 검색어 초기화
      setInstitutionSearchTerm("");
      setCourseTypeSearchTerm("");
      setCourseSearchTerm("");
      setRegionSearchTerm("서울");
      setSubRegionSearchTerm("도봉구");
      setShowInstitutionDropdown(false);
      setShowCourseTypeDropdown(false);
      setShowCourseDropdown(false);
      setShowRegionDropdown(false);
      setShowSubRegionDropdown(false);

      fetchCRMData();
      setEditingItem(null);
    } catch (error) {
      logger.error("수정 오류:", error);
      alert("수정 중 오류가 발생했습니다.");
    }
  };

  // 삭제 처리 (배치 처리로 대량 삭제 지원)
  const handleDelete = async (itemIds: string[]) => {
    if (!user?.name) return;

    // 삭제할 개수가 많을 경우 경고
    if (itemIds.length > 50) {
      const confirmDelete = confirm(
        `${itemIds.length}건의 데이터를 삭제하시겠습니까?\n\n⚠️ 대량 삭제는 시간이 걸릴 수 있습니다.\n이 작업은 되돌릴 수 없습니다.`
      );
      if (!confirmDelete) return;
    }

    try {
      // 삭제 전 데이터 조회 (로그 기록용)
      const { data: customersToDelete } = await supabase
        .from("customers")
        .select("*")
        .in("id", itemIds);

      // 삭제 전에 로그 기록 (삭제 전에 기록해야 foreign key constraint 오류 방지)
      if (customersToDelete && customersToDelete.length > 0) {
        for (const customer of customersToDelete) {
          await logCustomerDelete(
            customer.id,
            customer,
            user.id,
            user.name,
            user.branch,
            user.team
          );
        }
      }

      // 배치 크기 (한 번에 100개씩 삭제)
      const batchSize = 100;
      const batches: string[][] = [];

      // itemIds를 배치로 나누기
      for (let i = 0; i < itemIds.length; i += batchSize) {
        batches.push(itemIds.slice(i, i + batchSize));
      }

      // 각 배치를 순차적으로 삭제
      let totalDeleted = 0;
      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];

        // 진행 상황 표시 (대량 삭제 시)
        if (itemIds.length > 100 && i > 0) {
          logger.log(`삭제 진행 중: ${totalDeleted}/${itemIds.length}`);
        }

        const { error } = await supabase
          .from("customers")
          .delete()
          .in("id", batch);

        if (error) {
          logger.error("삭제 오류:", error);
          alert(
            `${totalDeleted}건 삭제 후 오류가 발생했습니다.\n\n오류: ${error.message}\n\n삭제된 데이터는 복구되지 않습니다.`
          );
          setSelectedItems([]);
          setSelectAll(false);
          fetchCRMData();
          return;
        }

        totalDeleted += batch.length;
      }

      alert(`✅ ${totalDeleted}건의 고객 정보가 성공적으로 삭제되었습니다.`);
      setSelectedItems([]);
      setSelectAll(false);
      fetchCRMData();
    } catch (error) {
      logger.error("삭제 오류:", error);
      alert("삭제 중 오류가 발생했습니다.\n\n" + (error as Error).message);
    }
  };

  // 수정 모드 처리
  const handleEdit = (itemId: string) => {
    const item = crmData.find((data) => data.id === itemId);
    if (!item) return;

    setFormData({
      customerType: item.customerType,
      courseType: item.courseType,
      course: item.course,
      institution: item.institution,
      customerName: item.customerName,
      contact: item.contact,
      education: item.education,
      region: item.region,
      subRegion: item.subRegion,
      paymentDate: item.paymentDate,
      classStartDate: item.classStartDate || "",
      studentId: item.studentId || "",
      paymentAmount: item.paymentAmount.toString(),
      subjectTheoryCount: item.subjectTheoryCount,
      subjectFaceToFaceCount: item.subjectFaceToFaceCount,
      subjectPracticeCount: item.subjectPracticeCount,
      inflowPath: item.inflowPath,
      notes: item.notes || "",
    });

    // 자동완성 검색어 설정
    setInstitutionSearchTerm(item.institution);
    setCourseTypeSearchTerm(item.courseType);
    setCourseSearchTerm(item.course);
    setRegionSearchTerm(item.region);
    setSubRegionSearchTerm(item.subRegion);

    setEditingItem(itemId);
  };

  // 수당 계산
  useEffect(() => {
    const calculateCommissionAmount = async () => {
      if (!formData.institution || !user?.id) {
        setCalculatedCommission(null);
        return;
      }

      try {
        const paymentAmountNum = formData.paymentAmount
          ? parseInt(formData.paymentAmount.replace(/,/g, "")) || 0
          : 0;

        // 과목 수 계산 (최대 8개)
        const totalSubjects = Math.min(
          formData.subjectTheoryCount +
            formData.subjectFaceToFaceCount +
            formData.subjectPracticeCount,
          8
        );

        // 데이터베이스에서 수수료 계산 및 검증
        const commissionResult = await calculateCommission(
          formData.institution,
          paymentAmountNum,
          totalSubjects
        );

        if (commissionResult.commission !== null) {
          setCalculatedCommission(commissionResult.commission);
          setCommissionMessage("");
        } else {
          setCalculatedCommission(null);
          setCommissionMessage(
            commissionResult.message || "수수료 계산에 실패했습니다."
          );
        }
      } catch (error) {
        logger.error("수당 계산 오류:", error);
        setCalculatedCommission(0);
      }
    };

    calculateCommissionAmount();
  }, [
    formData.institution,
    formData.paymentAmount,
    formData.subjectTheoryCount,
    formData.subjectFaceToFaceCount,
    formData.subjectPracticeCount,
    user?.id,
  ]);

  // 컴포넌트 마운트 시 현재 날짜로 필터 초기화
  useEffect(() => {
    setFilters({
      years: [],
      months: [],
      teams: [],
      managers: [],
    });
  }, []);

  // 컴포넌트 마운트 시 데이터 가져오기
  useEffect(() => {
    if (user?.name) {
      fetchCRMData();
    }
  }, [fetchCRMData]);

  // 기관 목록 로드
  useEffect(() => {
    loadInstitutions();
  }, []);

  // 인증 상태 확인 및 리다이렉트
  useEffect(() => {
    // isLoading이 false가 될 때까지 기다림
    if (isLoading) {
      return;
    }

    if (!user) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  // 모든 기관 목록 (어드민에서 동적으로 가져옴)
  const [institutionList, setInstitutionList] = useState<string[]>([]);

  const loadInstitutions = async () => {
    try {
      const institutions = await getAllInstitutions();
      setInstitutionList(institutions);
    } catch (error) {
      logger.error("기관 목록 로드 오류:", error);
      // 오류 시 기본 목록 사용
      setInstitutionList([
        "서사평",
        "서사평대면",
        "올티칭",
        "해밀",
        "이젠에듀",
        "이젠대면",
        "올패스",
        "라인원격",
        "케이스터디",
        "드림원격",
        "드림한국어",
        "드림미용",
        "에이스",
        "뉴엠경찰",
        "뉴엠소방",
        "뉴엠전기",
        "뉴엠한국어",
        "서사에",
        "아이티뱅크",
        "영산대",
        "이젠문헌정보",
      ]);
    }
  };

  // 모든 과정분류 목록
  const getAllCourseTypes = () => {
    return ["학점은행제"]; // 임시로 학점은행제만 선택 가능
  };

  // 모든 지역 목록
  const getAllRegions = () => {
    return [
      "서울",
      "부산",
      "대구",
      "인천",
      "광주",
      "대전",
      "울산",
      "세종",
      "경기",
      "강원",
      "충북",
      "충남",
      "전북",
      "전남",
      "경북",
      "경남",
      "제주",
    ];
  };

  // 지역별 세부지역 목록
  const getSubRegionsByRegion = (region: string) => {
    switch (region) {
      case "서울":
        return [
          "강남구",
          "강동구",
          "강북구",
          "강서구",
          "관악구",
          "광진구",
          "구로구",
          "금천구",
          "노원구",
          "도봉구",
          "동대문구",
          "동작구",
          "마포구",
          "서대문구",
          "서초구",
          "성동구",
          "성북구",
          "송파구",
          "양천구",
          "영등포구",
          "용산구",
          "은평구",
          "종로구",
          "중구",
          "중랑구",
        ];
      case "부산":
        return [
          "중구",
          "서구",
          "동구",
          "영도구",
          "부산진구",
          "동래구",
          "남구",
          "북구",
          "해운대구",
          "사하구",
          "금정구",
          "강서구",
          "연제구",
          "수영구",
          "사상구",
          "기장군",
        ];
      case "대구":
        return [
          "중구",
          "동구",
          "서구",
          "남구",
          "북구",
          "수성구",
          "달서구",
          "달성군",
        ];
      case "인천":
        return [
          "중구",
          "동구",
          "미추홀구",
          "연수구",
          "남동구",
          "부평구",
          "계양구",
          "서구",
          "강화군",
          "옹진군",
        ];
      case "광주":
        return ["동구", "서구", "남구", "북구", "광산구"];
      case "대전":
        return ["동구", "중구", "서구", "유성구", "대덕구"];
      case "울산":
        return ["중구", "남구", "동구", "북구", "울주군"];
      case "세종":
        return ["조치원읍", "연서면", "장군면", "전의면", "세종시"];
      case "경기":
        return [
          "수원시",
          "고양시",
          "용인시",
          "성남시",
          "부천시",
          "화성시",
          "안산시",
          "남양주시",
          "안양시",
          "평택시",
          "시흥시",
          "파주시",
          "의정부시",
          "김포시",
          "광주시",
          "광명시",
          "군포시",
          "하남시",
          "오산시",
          "양주시",
          "이천시",
          "구리시",
          "안성시",
          "포천시",
          "의왕시",
          "양평군",
          "여주시",
          "동두천시",
          "가평군",
          "과천시",
          "연천군",
        ];
      case "강원":
        return [
          "춘천시",
          "원주시",
          "강릉시",
          "동해시",
          "태백시",
          "속초시",
          "삼척시",
          "홍천군",
          "횡성군",
          "영월군",
          "평창군",
          "정선군",
          "철원군",
          "화천군",
          "양구군",
          "인제군",
          "고성군",
          "양양군",
        ];
      case "충북":
        return [
          "청주시",
          "충주시",
          "제천시",
          "보은군",
          "옥천군",
          "영동군",
          "증평군",
          "진천군",
          "괴산군",
          "음성군",
          "단양군",
        ];
      case "충남":
        return [
          "천안시",
          "공주시",
          "보령시",
          "아산시",
          "서산시",
          "논산시",
          "계룡시",
          "당진시",
          "금산군",
          "부여군",
          "서천군",
          "청양군",
          "홍성군",
          "예산군",
          "태안군",
        ];
      case "전북":
        return [
          "전주시",
          "군산시",
          "익산시",
          "정읍시",
          "남원시",
          "김제시",
          "완주군",
          "진안군",
          "무주군",
          "장수군",
          "임실군",
          "순창군",
          "고창군",
          "부안군",
        ];
      case "전남":
        return [
          "목포시",
          "여수시",
          "순천시",
          "나주시",
          "광양시",
          "담양군",
          "곡성군",
          "구례군",
          "고흥군",
          "보성군",
          "화순군",
          "장흥군",
          "강진군",
          "해남군",
          "영암군",
          "무안군",
          "함평군",
          "영광군",
          "장성군",
          "완도군",
          "진도군",
          "신안군",
        ];
      case "경북":
        return [
          "포항시",
          "경주시",
          "김천시",
          "안동시",
          "구미시",
          "영주시",
          "영천시",
          "상주시",
          "문경시",
          "경산시",
          "군위군",
          "의성군",
          "청송군",
          "영양군",
          "영덕군",
          "청도군",
          "고령군",
          "성주군",
          "칠곡군",
          "예천군",
          "봉화군",
          "울진군",
          "울릉군",
        ];
      case "경남":
        return [
          "창원시",
          "진주시",
          "통영시",
          "사천시",
          "김해시",
          "밀양시",
          "거제시",
          "양산시",
          "의령군",
          "함안군",
          "창녕군",
          "고성군",
          "남해군",
          "하동군",
          "산청군",
          "함양군",
          "거창군",
          "합천군",
        ];
      case "제주":
        return ["제주시", "서귀포시"];
      default:
        return [];
    }
  };

  // 필터링된 지역 목록
  const getFilteredRegions = () => {
    const allRegions = getAllRegions();
    if (regionSearchTerm === "") return allRegions;
    return allRegions.filter((region) =>
      region.toLowerCase().includes(regionSearchTerm.toLowerCase())
    );
  };

  // 필터링된 세부지역 목록
  const getFilteredSubRegions = () => {
    const subRegions = getSubRegionsByRegion(formData.region);
    if (subRegionSearchTerm === "") return subRegions;
    return subRegions.filter((subRegion) =>
      subRegion.toLowerCase().includes(subRegionSearchTerm.toLowerCase())
    );
  };

  // 과정분류별 기관 목록 (과정분류를 먼저 선택하고 기관을 보여주는 방식)
  const getInstitutionsByCourseType = (courseType: string) => {
    // 학점은행제는 모든 기관 표시
    if (courseType === "학점은행제") {
      return institutionList;
    }
    // 나중에 다른 과정분류 추가 시 분류
    // 일단 다른 과정분류는 전체 기관 표시
    return institutionList;
  };

  // 기관별 과목유형 목록 (기관을 먼저 선택하고 과목유형을 보여주는 방식)
  const getCourseTypesByInstitution = (institution: string) => {
    switch (institution) {
      case "서사평":
        return ["학점은행제"];
      case "서사평대면":
        return ["학점은행제"];
      case "올티칭":
        return ["학점은행제"];
      case "해밀":
        return ["학점은행제"];
      case "이젠에듀":
        return ["학점은행제"];
      case "이젠대면":
        return ["학점은행제"];
      case "올패스":
        return ["민간자격증"];
      case "라인원격":
        return ["인터넷강의"];
      case "케이스터디":
        return ["학점은행제"];
      case "드림원격":
        return ["인터넷강의"];
      case "드림한국어":
        return ["학점은행제"];
      case "드림미용":
        return ["실습서비스"];
      case "에이스":
        return ["민간자격증"];
      case "뉴엠경찰":
        return ["민간자격증"];
      case "뉴엠소방":
        return ["민간자격증"];
      case "뉴엠전기":
        return ["민간자격증"];
      case "뉴엠한국어":
        return ["학점은행제"];
      case "서사에":
        return ["학점은행제"];
      case "아이티뱅크":
        return ["인터넷강의"];
      case "영산대":
        return ["학점은행제"];
      case "이젠":
        return ["학점은행제"];
      case "이젠문헌정보":
        return ["학점은행제"];
      default:
        return getAllCourseTypes();
    }
  };

  // 과정분류별 과정 목록
  const getCoursesByCourseType = (
    courseType: string,
    institution?: string
  ): string[] => {
    // 특정 기관 선택 시 기관 이름을 세부과정으로 반환
    const specialInstitutions = [
      "뉴엠경찰",
      "뉴엠소방",
      "뉴엠 전기",
      "뉴엠전기",
      "뉴엠 한국어",
      "뉴엠한국어",
      "드림미용",
      "드림한국어",
    ];
    
    if (institution && specialInstitutions.includes(institution)) {
      return [institution];
    }

    switch (courseType) {
      case "학점은행제":
        return [
          "사회복지사2급",
          "보육교사2급",
          "평생교육사2급",
        "한국어교원2급",
        "아동학",
        "아동가족",
        ];
      case "민간자격증":
        return [
          "경찰공무원",
          "소방설비기사",
          "전기기사",
          "사회복지사2급",
          "보육교사2급",
          "평생교육사2급",
        "한국어교원2급",
        "아동학",
        "아동가족",
        ];
      case "인터넷강의":
        return [
          "사회복지사2급",
          "보육교사2급",
          "평생교육사2급",
          "한국어교원2급",
          "컴퓨터공학과",
          "정보통신공학과",
        "아동학",
        "아동가족",
        ];
      case "실습서비스":
        return [
          "미용사자격증",
          "피부관리사",
          "네일아티스트",
          "헤어디자이너",
          "메이크업아티스트",
        ];
      default:
      return ["사회복지사2급", "아동학", "아동가족"];
    }
  };

  // Hydration 오류 방지를 위해 클라이언트에서만 렌더링
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  if (!isClient || !user) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-500 mx-auto"></div>
          <p className="mt-4 text-gray-600">로딩 중...</p>
        </div>
      </div>
    );
  }

  return (
    <ThemeWrapper>
      <div className="min-h-screen bg-white dark:bg-gray-900">
        <Header />

        <div className="flex h-screen">
          {/* 왼쪽 패널 */}
        <div className="w-1/4 bg-gray-50 dark:bg-gray-800 p-6 overflow-y-auto relative form-container">
          {/* 고객 정보 입력 폼 */}
          <div className="mb-6 relative">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">매출 등록</h3>
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-1.5 text-sm font-medium text-[#64748b] dark:text-gray-300 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 hover:text-gray-700 dark:hover:text-white transition-colors focus:outline-none focus:ring-2 focus:ring-gray-300 dark:focus:ring-gray-500 cursor-pointer"
              >
                초기화
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* 과정분류 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                  과정분류 *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600  transition-all shadow-sm"
                    style={{ backgroundColor: 'white !important' }}
                    value={formData.courseType}
                    onChange={(e) => {
                      const value = e.target.value;
                      setFormData({
                        ...formData,
                        courseType: value,
                        institution: "", // 과정분류 변경 시 기관 초기화
                        course: "",
                      });
                      setCourseSearchTerm("");
                      setCourseTypeSearchTerm(value);
                      setInstitutionSearchTerm(""); // 기관 검색어도 초기화
                      setShowCourseTypeDropdown(true);
                      setCourseTypeSelectedIndex(-1);
                    }}
                    onFocus={() => {
                      setShowCourseTypeDropdown(true);
                      setCourseTypeSelectedIndex(-1);
                    }}
                    onBlur={() =>
                      setTimeout(() => {
                        setShowCourseTypeDropdown(false);
                        setCourseTypeSelectedIndex(-1);
                      }, 200)
                    }
                    onKeyDown={handleCourseTypeKeyDown}
                    placeholder="과정분류를 입력하세요"
                    disabled={false}
                    required
                  />
                  {showCourseTypeDropdown &&
                    getFilteredCourseTypes().length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {getFilteredCourseTypes().map((courseType, index) => (
                          <div
                            key={courseType}
                            className={`px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 cursor-pointer ${
                              index === courseTypeSelectedIndex
                                ? "bg-gray-100 dark:bg-gray-600 text-gray-800 dark:text-gray-200"
                                : ""
                            }`}
                            onClick={() => {
                              setFormData({
                                ...formData,
                                courseType: courseType,
                                institution: "", // 과정분류 선택 시 기관 초기화
                                course: "",
                              });
                              setCourseSearchTerm("");
                              setCourseTypeSearchTerm(courseType);
                              setInstitutionSearchTerm(""); // 기관 검색어도 초기화
                              setShowCourseTypeDropdown(false);
                              setCourseTypeSelectedIndex(-1);
                            }}
                          >
                            {courseType}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              </div>

              {/* 세부과정 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                  세부과정 *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600  transition-all shadow-sm"
                    value={formData.course}
                    onChange={(e) => {
                      const value = e.target.value;
                      setFormData({
                        ...formData,
                        course: value,
                      });
                      setCourseSearchTerm(value);
                      setShowCourseDropdown(true);
                      setCourseSelectedIndex(-1);
                    }}
                    onFocus={() => {
                      setShowCourseDropdown(true);
                      setCourseSelectedIndex(-1);
                    }}
                    onBlur={() =>
                      setTimeout(() => {
                        setShowCourseDropdown(false);
                        setCourseSelectedIndex(-1);
                      }, 200)
                    }
                    onKeyDown={handleCourseKeyDown}
                    placeholder="세부과정명을 입력하세요"
                    required
                    disabled={false}
                  />
                  {showCourseDropdown &&
                    formData.courseType &&
                    getFilteredCourses().length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {getFilteredCourses().map((course, index) => (
                          <div
                            key={course}
                            className={`px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 cursor-pointer ${
                              index === courseSelectedIndex
                                ? "bg-gray-100 dark:bg-gray-600 text-gray-800 dark:text-gray-200"
                                : ""
                            }`}
                            onClick={() => {
                              setFormData({
                                ...formData,
                                course: course,
                              });
                              setCourseSearchTerm(course);
                              setShowCourseDropdown(false);
                              setCourseSelectedIndex(-1);
                            }}
                          >
                            {course}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              </div>

              {/* 기관 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                  기관
                </label>
                <div className="relative">
                  <input
                    type="text"
                    className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600 transition-all shadow-sm"
                    value={formData.institution}
                    onChange={(e) => {
                      const value = e.target.value;
                      setFormData({
                        ...formData,
                        institution: value,
                      });
                      setInstitutionSearchTerm(value);
                      setShowInstitutionDropdown(true);
                      setInstitutionSelectedIndex(-1);
                    }}
                    onFocus={() => {
                      setShowInstitutionDropdown(true);
                      setInstitutionSelectedIndex(-1);
                    }}
                    onBlur={() =>
                      setTimeout(() => {
                        setShowInstitutionDropdown(false);
                        setInstitutionSelectedIndex(-1);
                      }, 200)
                    }
                    onKeyDown={handleInstitutionKeyDown}
                    placeholder="기관명을 입력하세요"
                    required
                  />
                  {showInstitutionDropdown &&
                    getFilteredInstitutions().length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {getFilteredInstitutions().map((institution, index) => (
                          <div
                            key={institution}
                            className={`px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 cursor-pointer ${
                              index === institutionSelectedIndex
                                ? "bg-gray-100 dark:bg-gray-600 text-gray-800 dark:text-gray-200"
                                : ""
                            }`}
                            onClick={() => {
                              // 특정 기관인 경우 세부과정도 자동으로 설정
                              const specialInstitutions = [
                                "뉴엠경찰",
                                "뉴엠소방",
                                "뉴엠 전기",
                                "뉴엠전기",
                                "뉴엠 한국어",
                                "뉴엠한국어",
                                "드림미용",
                                "드림한국어",
                              ];
                              
                              const shouldSetCourse = specialInstitutions.includes(institution);
                              
                              setFormData({
                                ...formData,
                                institution: institution,
                                course: shouldSetCourse ? institution : formData.course,
                              });
                              setCourseSearchTerm(shouldSetCourse ? institution : formData.course);
                              setInstitutionSearchTerm(institution);
                              setShowInstitutionDropdown(false);
                              setInstitutionSelectedIndex(-1);
                            }}
                          >
                            {institution}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              </div>

              {/* 개강반 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                  개강반 *
                </label>
                <input
                  type="date"
                  className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600  transition-all shadow-sm"
                  value={formData.classStartDate}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      classStartDate: e.target.value,
                    })
                  }
                  required
                />
              </div>

              {/* 학생아이디 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                  학생아이디
                </label>
                <input
                  type="text"
                  className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600  transition-all shadow-sm"
                  value={formData.studentId}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      studentId: e.target.value,
                    })
                  }
                  placeholder="학생아이디를 입력하세요"
                />
              </div>

              {/* 고객명 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                  고객명 *
                </label>
                <input
                  type="text"
                  className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600 transition-all shadow-sm"
                  value={formData.customerName}
                  onChange={(e) =>
                    setFormData({ ...formData, customerName: e.target.value })
                  }
                  required
                />
              </div>

              {/* 연락처 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                  연락처 *
                </label>
                <input
                  type="text"
                  className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600  transition-all shadow-sm"
                  value={formData.contact}
                  onChange={(e) => {
                    const formatted = formatPhoneNumber(e.target.value);
                    setFormData({ ...formData, contact: formatted });
                  }}
                  placeholder="010-0000-0000"
                  maxLength={13}
                  required
                />
              </div>

              {/* 최종학력 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                  최종학력 *
                </label>
                <select
                  className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600  transition-all shadow-sm"
                  value={formData.education}
                  onChange={(e) =>
                    setFormData({ ...formData, education: e.target.value })
                  }
                  required
                >
                  <option value="고등학교 졸업">고등학교 졸업</option>
                  <option value="2년제 졸업">2년제 졸업</option>
                  <option value="3년제 졸업">3년제 졸업</option>
                  <option value="4년제 졸업">4년제 졸업</option>
                  <option value="2년제 중퇴">2년제 중퇴</option>
                  <option value="3년제 중퇴">3년제 중퇴</option>
                  <option value="4년제 중퇴">4년제 중퇴</option>
                </select>
              </div>

              {/* 지역 */}
              <div className="grid grid-cols-2 gap-3">
                <div className="relative">
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                    지역
                  </label>
                  <input
                    type="text"
                    className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600  transition-all shadow-sm"
                    placeholder="지역을 입력하세요"
                    value={regionSearchTerm}
                    onChange={(e) => {
                      setRegionSearchTerm(e.target.value);
                      setShowRegionDropdown(true);
                      setRegionSelectedIndex(-1);
                    }}
                    onFocus={() => setShowRegionDropdown(true)}
                    onKeyDown={handleRegionKeyDown}
                  />
                  {showRegionDropdown && getFilteredRegions().length > 0 && (
                    <div 
                      className="absolute z-10 w-full mt-1 border border-gray-300 rounded-lg shadow-lg max-h-48 overflow-y-auto"
                      style={{ backgroundColor: 'white' }}
                    >
                      {getFilteredRegions().map((region, index) => (
                        <div
                          key={region}
                          className={`px-3 py-2 text-sm cursor-pointer ${
                            index === regionSelectedIndex ? "bg-blue-100" : ""
                          }`}
                          style={{ 
                            color: '#111827',
                            backgroundColor: index === regionSelectedIndex ? '#dbeafe' : 'transparent'
                          }}
                          onMouseEnter={(e) => {
                            if (index !== regionSelectedIndex) {
                              e.currentTarget.style.backgroundColor = '#eff6ff';
                            }
                          }}
                          onMouseLeave={(e) => {
                            if (index !== regionSelectedIndex) {
                              e.currentTarget.style.backgroundColor = 'transparent';
                            }
                          }}
                          onClick={() => {
                            setFormData({
                              ...formData,
                              region: region,
                              subRegion: "", // 지역이 바뀌면 세부지역 초기화
                            });
                            setRegionSearchTerm(region);
                            setSubRegionSearchTerm("");
                            setShowRegionDropdown(false);
                            setRegionSelectedIndex(-1);
                          }}
                        >
                          {region}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="relative">
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                    세부지역
                  </label>
                  <input
                    type="text"
                    className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600  transition-all shadow-sm"
                    placeholder="세부지역을 입력하세요"
                    value={subRegionSearchTerm}
                    onChange={(e) => {
                      setSubRegionSearchTerm(e.target.value);
                      setShowSubRegionDropdown(true);
                      setSubRegionSelectedIndex(-1);
                    }}
                    onFocus={() => setShowSubRegionDropdown(true)}
                    onKeyDown={handleSubRegionKeyDown}
                  />
                  {showSubRegionDropdown &&
                    getFilteredSubRegions().length > 0 && (
                      <div 
                        className="absolute z-10 w-full mt-1 border border-gray-300 rounded-lg shadow-lg max-h-48 overflow-y-auto"
                        style={{ backgroundColor: 'white' }}
                      >
                        {getFilteredSubRegions().map((subRegion, index) => (
                          <div
                            key={subRegion}
                            className={`px-3 py-2 text-sm cursor-pointer ${
                              index === subRegionSelectedIndex ? "bg-blue-100" : ""
                            }`}
                            style={{ 
                              color: '#111827',
                              backgroundColor: index === subRegionSelectedIndex ? '#dbeafe' : 'transparent'
                            }}
                            onMouseEnter={(e) => {
                              if (index !== subRegionSelectedIndex) {
                                e.currentTarget.style.backgroundColor = '#eff6ff';
                              }
                            }}
                            onMouseLeave={(e) => {
                              if (index !== subRegionSelectedIndex) {
                                e.currentTarget.style.backgroundColor = 'transparent';
                              }
                            }}
                            onClick={() => {
                              setFormData({
                                ...formData,
                                subRegion: subRegion,
                              });
                              setSubRegionSearchTerm(subRegion);
                              setShowSubRegionDropdown(false);
                              setSubRegionSelectedIndex(-1);
                            }}
                          >
                            {subRegion}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              </div>

              {/* 결제일자 */}
              <div className="relative">
                <label className="block text-xs font-medium text-gray-600 mb-1 relative">
                  결제일자 *
                </label>
                <input
                  type="date"
                  className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600  transition-all shadow-sm"
                  value={formData.paymentDate}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      paymentDate: e.target.value,
                    })
                  }
                />
              </div>

              {/* 결제금액 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                  결제금액 *
                </label>
                <input
                  type="text"
                  className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600  transition-all shadow-sm"
                  value={formData.paymentAmount}
                  onChange={(e) => {
                    const value = e.target.value.replace(/[^0-9]/g, "");
                    const formattedValue = value.replace(
                      /\B(?=(\d{3})+(?!\d))/g,
                      ","
                    );
                    setFormData({
                      ...formData,
                      paymentAmount: formattedValue,
                    });
                  }}
                  placeholder="600,000"
                />
                {/* 예상 수수료 표시 - 전체 주석 처리 (나중에 복구) */}
                {false && formData.institution && (
                  <div className="mt-2 p-2 border rounded-lg">
                    {formData.paymentAmount ? (
                      false ? (
                        <></>
                      ) : (
                        <div className="text-xs text-red-600 font-medium">
                          {commissionMessage ||
                            "⚠️ 과목 수를 입력해야 수수료가 계산됩니다"}
                        </div>
                      )
                    ) : (
                      <div className="text-xs text-blue-600 font-medium">
                        {(() => {
                          const inst = formData.institution;
                          const bases = institutionBaseMap[inst] || [];
                          const baseStr = bases.length > 0 ? bases.map(n => n.toLocaleString()).join(', ') : '등록된 기준 금액';
                          const amountNum = formData.paymentAmount ? parseInt(formData.paymentAmount.replace(/,/g, ''), 10) : 0;
                          const totalSubjects = (formData.subjectTheoryCount || 0) + (formData.subjectFaceToFaceCount || 0) + (formData.subjectPracticeCount || 0);
                          const expected: number[] = [];
                          if (amountNum && bases.length) {
                            for (const b of bases) {
                              for (let i = 1; i <= 8; i++) {
                                if (b * i === amountNum && !expected.includes(i)) expected.push(i);
                              }
                            }
                          }
                          return (
                            <>
                              💡 {inst} 기관은 {baseStr}원의 1~8배 금액만 허용됩니다
                              {amountNum > 0 && (
                                <>
                                  <br />
                                  {amountNum.toLocaleString()}원은 과목수 {expected.length > 0 ? expected.join(' 또는 ') : 'N'}개와 일치해야 합니다 (현재: {totalSubjects}개)
                                </>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 과목수 */}
              {(formData.courseType === "학점은행제" ||
                formData.courseType === "민간자격증" ||
                formData.courseType === "인터넷강의" ||
                formData.courseType === "실습서비스" ||
                formData.courseType === "일반과목" ||
                formData.courseType === "일반" ||
                formData.courseType === "원격" ||
                formData.courseType === "한국어교원" ||
                formData.courseType === "대면과목" ||
                formData.courseType === "경찰" ||
                formData.courseType === "전기" ||
                formData.courseType === "소방" ||
                formData.courseType === "컴퓨터공학" ||
                formData.courseType === "문헌정보학") && (
                <div>
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                    과목수 *
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="8"
                    className="w-full bg-white dark:bg-gray-700 border border-gray-100 dark:border dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-600  transition-all shadow-sm"
                    value={
                      formData.subjectTheoryCount +
                        formData.subjectFaceToFaceCount +
                        formData.subjectPracticeCount || ""
                    }
                    onChange={(e) => {
                      const value = e.target.value;
                      if (value === "") {
                        // 빈 값일 때는 0으로 설정
                        setFormData({
                          ...formData,
                          subjectTheoryCount: 0,
                          subjectFaceToFaceCount: 0,
                          subjectPracticeCount: 0,
                        });
                      } else {
                        const totalCount = parseInt(value) || 0;
                        // 이론과목을 우선으로 설정 (실제로는 사용자가 선택할 수 있도록 수정 필요)
                        setFormData({
                          ...formData,
                          subjectTheoryCount: Math.min(
                            Math.max(totalCount, 0),
                            8
                          ),
                          subjectFaceToFaceCount: 0,
                          subjectPracticeCount: 0,
                        });
                      }
                    }}
                    placeholder="과목수 입력"
                  />
                </div>
              )}

              {/* 기타사항/특이사항 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                  기타사항/특이사항
                </label>
                <textarea
                  className="w-full bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all shadow-sm resize-none"
                  value={formData.notes}
                  onChange={(e) =>
                    setFormData({ ...formData, notes: e.target.value })
                  }
                  placeholder="특이사항이나 기타사항을 입력하세요..."
                  rows={3}
                />
              </div>

              {/* 버튼 */}
              <div className="flex space-x-3 pt-6">
                <button
                  type="button"
                  onClick={() => setIsBulkUploadOpen(true)}
                  className="flex-1 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 py-3 px-4 rounded-xl hover:bg-gray-200 dark:hover:bg-gray-600 transition-all font-semibold shadow-sm"
                >
                  일괄등록
                </button>
                <button
                  type="submit"
                  className="flex-1 !bg-blue-600 dark:!bg-blue-700 text-white py-3 px-4 rounded-xl hover:!bg-blue-700 dark:hover:!bg-blue-800 transition-all font-semibold shadow-sm"
                >
                  {editingItem ? "수정" : "등록"}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* 오른쪽 메인 콘텐츠 */}
        <div className="flex-1 p-8  min-w-0">
          {/* 헤더 */}
          <div className="mb-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white">매출관리</h2>
            </div>


            {/* 첫 번째 줄: 검색(왼쪽) + 액션 버튼들(오른쪽) */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-2">
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">
                  검색:
                </label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="고객명, 연락처, 기관명, 담당자로 검색..."
                    className="pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:border-transparent w-80 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-200"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                  
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <svg
                      className="h-4 w-4 text-gray-400"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                      />
                    </svg>
                  </div>
                  
                </div>
          
              </div>
              
              <div className="flex items-center space-x-3">
                <button
                  onClick={resetFilters}
                  className="px-4 py-2 bg-gray-500 hover:bg-gray-600 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  초기화
                </button>
                <button
                  onClick={() => {
                    // 엑셀 다운로드 로직
                    const exportToExcel = () => {
                      const dataToExport = crmData.map((item, index) => ({
                        번호: index + 1,
                        기관: item.institution,
                        과정분류: item.courseType,
                        세부과정: item.course,
                        개강반: item.classStartDate || "-",
                        학생아이디: item.studentId || "-",
                        고객명: item.customerName,
                        연락처: item.contact,
                        교육수준: item.education,
                        지역: item.region,
                        세부지역: item.subRegion,
                        결제일: item.paymentDate || "-",
                        결제금액: item.paymentAmount,
                        이론과목수: item.subjectTheoryCount,
                        대면과목수: item.subjectFaceToFaceCount,
                        실습과목수: item.subjectPracticeCount,
                        유입경로: item.inflowPath,
                        비고: item.notes || "-",
                        팀: item.team || "4팀",
                        담당자: item.manager,
                        등록일: item.registrationDate || "-"
                      }));
                      
                      const ws = XLSX.utils.json_to_sheet(dataToExport);
                      const wb = XLSX.utils.book_new();
                      XLSX.utils.book_append_sheet(wb, ws, "매출데이터");
                      XLSX.writeFile(wb, `매출데이터_${new Date().toISOString().split('T')[0]}.xlsx`);
                    };
                    exportToExcel();
                  }}
                  className="!bg-blue-600 dark:!bg-blue-700 text-white px-4 py-2 rounded-lg hover:!bg-blue-700 dark:hover:!bg-blue-800 transition-all font-semibold shadow-sm"
                >
                  엑셀 다운로드
                </button>
              </div>
            </div>

            {/* 두 번째 줄: 필터들 - 왼쪽 정렬 */}
            <div className="flex items-center mb-6">
              <div className="flex items-center space-x-4">
                <MultiSelectDropdown
                  label="연도"
                  options={[
                    { value: "2023", label: "2023년" },
                    { value: "2024", label: "2024년" },
                    { value: "2025", label: "2025년" },
                    { value: "2026", label: "2026년" }
                  ]}
                  selectedValues={filters.years}
                  onSelectionChange={(years) => {
                    // 필터 변경 전에 스크롤 위치 저장
                    const scroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
                    if (scroll > 0) {
                      localStorage.setItem('scrollPosition', scroll.toString());
                    }
                    
                    setFilters(prev => ({ ...prev, years }));
                    setHasFilterInteraction(true);
                  }}
                  isOpen={isYearDropdownOpen}
                  onToggle={toggleYearDropdown}
                  placeholder="연도 선택"
                />
                <MultiSelectDropdown
                  label="월"
                  options={Array.from({ length: 12 }, (_, i) => ({ 
                    value: (i + 1).toString(), 
                    label: `${i + 1}월` 
                  }))}
                  selectedValues={filters.months}
                  onSelectionChange={(months) => {
                    // 필터 변경 전에 스크롤 위치 저장
                    const scroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
                    if (scroll > 0) {
                      localStorage.setItem('scrollPosition', scroll.toString());
                    }
                    
                    setFilters(prev => ({ ...prev, months }));
                    setHasFilterInteraction(true);
                  }}
                  isOpen={isMonthDropdownOpen}
                  onToggle={toggleMonthDropdown}
                  placeholder="월 선택"
                />
                <MultiSelectDropdown
                  label="팀"
                  options={(() => {
                    const teams = Array.from(new Set(
                      ((userPermission === 'master_admin' || userPermission === 'branch_manager')
                        ? allCrmData.map(item => item.team || '4팀')
                        : allCrmData.filter(item => item.team === user?.team).map(item => item.team || '4팀')
                      )
                    )).filter(team => team && team.trim() !== "");
                    
                    // 원하는 순서로 정렬
                    const teamOrder = ['1팀', '1-1팀', '2팀', '3팀', '4팀'];
                    const sortedTeams = teams.sort((a, b) => {
                      const indexA = teamOrder.indexOf(a);
                      const indexB = teamOrder.indexOf(b);
                      
                      // 순서에 있는 팀은 순서대로, 없는 팀은 뒤에
                      if (indexA === -1 && indexB === -1) return a.localeCompare(b);
                      if (indexA === -1) return 1;
                      if (indexB === -1) return -1;
                      return indexA - indexB;
                    });
                    
                    return sortedTeams.map(team => ({ value: team, label: team }));
                  })()}
                  selectedValues={filters.teams}
                  onSelectionChange={(teams) => {
                    // 필터 변경 전에 스크롤 위치 저장
                    const scroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
                    if (scroll > 0) {
                      localStorage.setItem('scrollPosition', scroll.toString());
                    }
                    
                    setFilters(prev => ({ ...prev, teams }));
                    setHasFilterInteraction(true);
                  }}
                  isOpen={isTeamDropdownOpen}
                  onToggle={toggleTeamDropdown}
                  placeholder="팀 선택"
                />
                <MultiSelectDropdown
                  label="담당자"
                  options={Array.from(new Set(
                    (filters.teams.length > 0
                      ? allCrmData.filter(item => filters.teams.includes(item.team)).map(item => item.manager)
                      : ((userPermission === 'master_admin' || userPermission === 'branch_manager')
                          ? allCrmData.map(item => item.manager)
                          : allCrmData.filter(item => item.team === user?.team).map(item => item.manager))
                    ).filter(manager => manager && manager.trim() !== "")
                  )).map(manager => ({ value: manager, label: manager }))}
                  selectedValues={filters.managers}
                  onSelectionChange={(managers) => {
                    // 필터 변경 전에 스크롤 위치 저장
                    const scroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
                    if (scroll > 0) {
                      localStorage.setItem('scrollPosition', scroll.toString());
                    }
                    
                    setFilters(prev => ({ ...prev, managers }));
                    setHasFilterInteraction(true);
                  }}
                  isOpen={isManagerDropdownOpen}
                  onToggle={toggleManagerDropdown}
                  placeholder="담당자 선택"
                />
                
              </div>
             
              <div className="flex items-center space-x-6 px-6">
                {selectedItems.length > 0 && (
                  <>
                    <button
                      onClick={() => {
                        const editableItems = getEditableItems();
                        if (editableItems.length === 0) {
                          alert("수정 권한이 없는 항목이 포함되어 있습니다. 현재 년월의 본인 데이터만 수정 가능합니다.");
                          return;
                        }
                        if (editableItems.length === 1) {
                          handleEdit(editableItems[0]);
                        } else {
                          alert(
                            "수정은 하나씩만 가능합니다. 하나의 항목만 선택해주세요."
                          );
                        }
                      }}
                      className={`px-4 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                        getEditableItems().length === 1
                          ? "!bg-blue-600 dark:!bg-blue-700 text-white hover:!bg-blue-700 dark:hover:!bg-blue-800"
                          : "bg-gray-300 text-gray-500 cursor-not-allowed"
                      }`}
                      disabled={getEditableItems().length !== 1}
                    >
                      수정 ({getEditableItems().length})
                    </button>
                    <button
                      onClick={() => {
                        const editableItems = getEditableItems();
                        if (editableItems.length === 0) {
                          alert("삭제 권한이 없는 항목이 포함되어 있습니다. 현재 년월의 본인 데이터만 삭제 가능합니다.");
                          return;
                        }
                        if (
                          confirm(
                            `선택된 ${editableItems.length}건의 데이터를 삭제하시겠습니까?`
                          )
                        ) {
                          handleDelete(editableItems);
                        }
                      }}
                      className={`px-4 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                        getEditableItems().length > 0
                          ? "bg-red-600 text-white hover:bg-red-700"
                          : "bg-gray-300 text-gray-500 cursor-not-allowed"
                      }`}
                      disabled={getEditableItems().length === 0}
                    >
                      삭제 ({getEditableItems().length})
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex justify-between items-center mb-4 mr-2">
              <div className="text-sm text-gray-600">
                총 {filteredData.length}건의 데이터  <span className="text-sm text-gray-500">
                    (※ 데이터 색상이 노란색이면 수정요청, 빨간색이면 환불 표시입니다.)
                  </span>
              
                 
                  
                {selectedItems.length > 0 && (
                  <span className="ml-2 text-[#2b7fff] font-medium">
                    ({selectedItems.length}개 선택됨)
                  </span>
                  
                )}
                
              </div>
              <div className="flex space-x-6 text-sm">
                <div className="text-gray-600">
                  내 매출:{" "}
                  <span className="font-semibold text-blue-600">
                    {personalSummaryData.personalSales.toLocaleString()}원
                  </span>
                </div>
                {/** 내 총 수수료 - 숨김 (복원 가능) **/}
                {false && (
                  <div className="text-gray-600">
                    내 총 수수료:{" "}
                    <span className="font-semibold text-blue-600">
                      {personalSummaryData.personalCommission.toLocaleString()}원
                    </span>
                  </div>
                )}
                {personalSummaryData.showTeamData && (
                  <>
                    <div className="text-gray-600">
                      {userPermission === 'master_admin' ? "전체 매출" : 
                       userPermission === 'branch_manager' ? `${user.branch} 매출` :
                       userPermission === 'team_leader' ? `${user.team} 매출` : "팀 매출"}:{" "}
                      <span className="font-semibold text-blue-600">
                        {personalSummaryData.teamSales.toLocaleString()}원
                      </span>
                    </div>
                    {/** 전체 수수료 - 숨김 (복원 가능) **/}
                    {false && (
                      <div className="text-gray-600">
                        {userPermission === 'master_admin' ? "전체 수수료" : 
                         userPermission === 'branch_manager' ? `${user?.branch ?? ''} 수수료` :
                         userPermission === 'team_leader' ? `${user?.team ?? ''} 수수료` : "팀 수수료"}:{" "}
                        <span className="font-semibold text-blue-600">
                          {personalSummaryData.teamCommission.toLocaleString()}원
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* 데이터 테이블 */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
            <div className="overflow-x-auto min-w-full">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-200">
                <thead className="bg-gray-50 dark:bg-gray-700">
                  <tr>
                    <th className="px-6 py-4 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 uppercase tracking-wider">
                      <input
                        type="checkbox"
                        checked={
                          selectAll &&
                          displayData.length > 0 &&
                          selectedItems.length === displayData.filter(item => canEditOrDelete(item)).length
                        }
                        onChange={(e) => handleSelectAll(e.target.checked)}
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      팀
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      담당자
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      기관명
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      개강반
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      학생아이디
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      고객명
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      연락처
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      결제일자
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      결제금액
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      과목수
                    </th>
                    {/** 수수료 컬럼 헤더 숨김 **/}
                    {false && (
                      <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                        수수료
                      </th>
                    )}
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      특이사항
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-200">
                  {displayData.map((item, index) => (
                    <tr
                      key={item.id}
                      onClick={() => {
                        setSelectedNotesItem(item);
                        setIsNotesModalOpen(true);
                      }}
                      className={`transition-colors cursor-pointer ${
                        item.refund_status === "completed"
                          ? "bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/30"
                          : item.modification_request === "requested"
                          ? "bg-yellow-50 hover:bg-yellow-100 dark:bg-yellow-300/20 dark:hover:bg-yellow-500/30"
                          : "hover:bg-gray-50 dark:hover:bg-gray-700"
                      }`}
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedItems.includes(item.id)}
                          disabled={!canEditOrDelete(item)}
                          onChange={(e) => {
                            e.stopPropagation(); // 행 클릭 이벤트 방지
                            if (canEditOrDelete(item)) {
                              handleItemSelect(item.id, e.target.checked);
                            }
                          }}
                          onClick={(e) => e.stopPropagation()} // 추가 보안
                          className={`rounded border-gray-300 text-blue-600 focus:ring-blue-500 ${
                            !canEditOrDelete(item) ? 'opacity-50 cursor-not-allowed' : ''
                          }`}
                        />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                        {item.team}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                        {highlightSearchTerm(item.manager, searchTerm)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                        <div>
                          {highlightSearchTerm(
                            getInstitutionAbbreviation(item.institution),
                            searchTerm
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                        {item.classStartDate || "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                        {item.studentId || "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                        <div>
                          {highlightSearchTerm(item.customerName, searchTerm)}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                        {highlightSearchTerm(item.contact, searchTerm)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                        {item.paymentDate || "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                        {item.paymentAmount
                          ? `${item.paymentAmount.toLocaleString()}원`
                          : "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                        {(() => {
                          const totalSubjects =
                            item.subjectTheoryCount +
                            item.subjectFaceToFaceCount +
                            item.subjectPracticeCount;
                          return totalSubjects > 0 ? totalSubjects : "-";
                        })()}
                      </td>
                      {/** 수수료 셀 숨김 **/}
                      {false && (
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                          <div className="text-blue-600 font-medium">
                            {item.commission
                              ? `${item.commission.toLocaleString()}원`
                              : "-"}
                          </div>
                        </td>
                      )}
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                        {item.notes ? "📝" : "➕"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            
            {/* 페이지네이션 */}
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalCount={filteredData.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              pageSizeOptions={[10, 20, 50, 100]}
              showPageSizeSelector={false}
              className="mt-4"
            />
          </div>
        </div>
      </div>

      {/* 일괄 업로드 모달 */}
      <BulkUploadModal
        isOpen={isBulkUploadOpen}
        onClose={() => setIsBulkUploadOpen(false)}
        onSuccess={fetchCRMData}
        user={user!}
      />

      {/* 특이사항 모달 */}
      {isNotesModalOpen && selectedNotesItem && (
        <div className="fixed inset-0 bg-[#00000070] bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-2xl mx-4">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-900">
                특이사항 / 기타사항
              </h3>
              <button
                onClick={() => {
                  setIsNotesModalOpen(false);
                  setSelectedNotesItem(null);
                }}
                className="text-gray-400 hover:text-gray-600"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <div className="mb-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="font-medium text-gray-600">고객명:</span>
                  <span className="ml-2 text-gray-900">{selectedNotesItem.customerName}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-600">연락처:</span>
                  <span className="ml-2 text-gray-900">{selectedNotesItem.contact}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-600">기관:</span>
                  <span className="ml-2 text-gray-900">{selectedNotesItem.institution}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-600">과정:</span>
                  <span className="ml-2 text-gray-900">{selectedNotesItem.course}</span>
                </div>
              </div>
            </div>

            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                특이사항 / 기타사항
              </label>
              <textarea
                value={selectedNotesItem.notes || ""}
                onChange={(e) => {
                  setSelectedNotesItem({
                    ...selectedNotesItem,
                    notes: e.target.value
                  });
                }}
                className="w-full h-32 p-3 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                placeholder="특이사항이나 기타사항을 입력하세요..."
              />
            </div>

            <div className="flex justify-end space-x-3">
              <button
                onClick={() => {
                  setIsNotesModalOpen(false);
                  setSelectedNotesItem(null);
                }}
                className="px-4 py-2 text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
              >
                취소
              </button>
              <button
                onClick={async () => {
                  try {
                    const { error } = await supabase
                      .from("customers")
                      .update({ notes: selectedNotesItem.notes })
                      .eq("id", selectedNotesItem.id);

                    if (error) {
                      logger.error("특이사항 업데이트 오류:", error);
                      alert("특이사항 저장 중 오류가 발생했습니다.");
                      return;
                    }

                    alert("특이사항이 성공적으로 저장되었습니다.");
                    setIsNotesModalOpen(false);
                    setSelectedNotesItem(null);
                    fetchCRMData();
                  } catch (error) {
                    logger.error("특이사항 저장 오류:", error);
                    alert("특이사항 저장 중 오류가 발생했습니다.");
                  }
                }}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                저장
              </button>
            </div>
          </div>
        </div>
      
      )}
      </div>
    </ThemeWrapper>
  );
}

