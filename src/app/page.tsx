"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { checkOnboardingStatus } from "@/lib/onboarding";
import Header from "@/components/Navigation";
import ProfileAvatar from "@/components/ProfileAvatar";
import DeadlineAlert from "@/components/DeadlineAlert";
import { getRecentPosts } from "@/lib/board";
import { getRecentMeetingReservations } from "@/lib/meetingRooms";
import { getDepartmentColor } from "@/lib/utils";
import {
  getApprovedVacationRequests,
  getPendingApprovalDocuments,
} from "@/lib/approval";
import { getWorkCooperationRequests } from "@/lib/workCooperation";
import { getSalesConsultationRequests } from "@/lib/salesConsultation";
import { supabase } from "@/lib/supabase";
import { getKPITargets, getDefaultKPIData, type KPIData } from "@/lib/kpi";
import { getUserAnnualLeave, type AnnualLeaveStats } from "@/lib/annualLeave";
import type { MeetingReservation } from "@/lib/meetingRooms";
import type { ApprovalDocument } from "@/types/approval";
import type { WorkCooperationRequest } from "@/lib/workCooperation";
import BoardDetailModal from "@/components/BoardDetailModal";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import { useMaintenanceCheck } from "@/utils/maintenanceCheck";
import {
  Mail,
  FileText,
  Search,
  ChevronRight,
  Target,
  TrendingUp,
  Users,
  DollarSign,
  Calendar,
  User,
} from "lucide-react";
import Link from "next/link";

interface DashboardData {
  todayEmails: number;
  pendingDocuments: number;
  urgentDocuments: number;
}

interface Post {
  id: string;
  title: string;
  content: string;
  category: string;
  created_at: string;
  author: string;
  position: string;
  branch: string;
  team: string;
}

interface InstitutionRequest {
  id: string;
  institution: string;
  student_name: string;
  student_id: string;
  contact: string;
  request_content: string | null;
  matched_customer_id: string | null;
  matched_manager: string | null;
  matched_team_leader: string | null;
  is_processed_by_manager: boolean;
  is_confirmed_by_team_leader: boolean;
  manager_note: string | null;
  team_leader_note: string | null;
  created_at: string;
}

// 팀장 매핑
const teamLeaderMap: Record<string, string> = {
  "장은혜": "장은혜",
  "서인식": "장은혜",
  "신푸른": "장은혜",
  "강도연": "장은혜",
  "강보람": "장은혜",
  "권성범": "장은혜",
  "김정원": "장은혜",
  "김하준": "장은혜",
  "오상훈": "장은혜",
  "윤수경": "장은혜",
  "이재준": "장은혜",
  "임주영": "장은혜",
  "조상현": "장은혜",
  "조성혁": "장은혜",
  "홍성찬": "장은혜",
  "이하은": "장은혜",
  "이영조": "이하은",
  "이준구": "이하은",
  "배상욱": "이하은",
  "박서연": "배상욱",
  "장윤희": "배상욱",
  "김채완": "장은혜",
  "조민서": "김채완",
  "김정현": "김채완",
};

const getTeamLeader = (manager: string): string => {
  if (!manager) return "-";
  return teamLeaderMap[manager.trim()] ?? "-";
};

const INSTITUTION_ALIAS_MAP: Record<string, string> = {
  "서울사이버평생교육원": "서사평",
  "서사평": "서사평",
  "올티칭": "올티칭",
};

const normalizeInstitutionName = (value: string): string => {
  if (!value) return "";
  const trimmedValue = value.trim();
  return INSTITUTION_ALIAS_MAP[trimmedValue] || trimmedValue;
};

// 회의실 이름을 표시용으로 변환하는 함수 (경영지원본부, 브랜드마케팅본부 -> 본사)
const normalizeRoomName = (name: string | null | undefined): string => {
  if (!name) return "";
  if (name === "경영지원본부" || name === "브랜드마케팅본부") {
    return "본사";
  }
  return name;
};

export default function HomePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const { MaintenanceGuard } = useMaintenanceCheck();
  const [currentTime, setCurrentTime] = useState(new Date());
  const [recentPosts, setRecentPosts] = useState<Post[]>([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState("공지사항");
  const [hasNewPosts, setHasNewPosts] = useState(false);
  const [newPostsByCategory, setNewPostsByCategory] = useState<{
    [key: string]: boolean;
  }>({
    공지사항: false,
    "업무 공지": false,
    "회사 알림": false,
  });
  const [recentMeetingReservations, setRecentMeetingReservations] = useState<
    MeetingReservation[]
  >([]);
  const [meetingReservationsLoading, setMeetingReservationsLoading] =
    useState(true);
  const [vacationRequests, setVacationRequests] = useState<ApprovalDocument[]>(
    []
  );
  const [vacationLoading, setVacationLoading] = useState(true);
  const [workCooperationRequests, setWorkCooperationRequests] = useState<
    WorkCooperationRequest[]
  >([]);
  const [workCooperationLoading, setWorkCooperationLoading] = useState(false);
  const [salesConsultationRequests, setSalesConsultationRequests] = useState<
    any[]
  >([]);
  const [salesConsultationLoading, setSalesConsultationLoading] = useState(false);
  const [notifiedSalesConsultations, setNotifiedSalesConsultations] = useState<Set<string>>(new Set());
  const [hasShownInitialNotification, setHasShownInitialNotification] = useState<boolean>(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [calendarDate, setCalendarDate] = useState(new Date()); // 캘린더 표시용 날짜
  const [kpiData, setKpiData] = useState<KPIData[]>([]);
  const [kpiLoading, setKpiLoading] = useState(true);
  const [institutionRequests, setInstitutionRequests] = useState<InstitutionRequest[]>([]);
  const [institutionRequestsLoading, setInstitutionRequestsLoading] = useState(false);
  const [isInstitutionManager, setIsInstitutionManager] = useState(false);
  
  // 게시판 모달 상태
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  // 프리랜서 여부 확인 (position 또는 permission_type 체크)
  const [isFreelancer, setIsFreelancer] = useState(false);
  
  // 프리랜서 여부 확인
  useEffect(() => {
    const checkFreelancer = async () => {
      if (!user) {
        setIsFreelancer(false);
        return;
      }
      
      // position 또는 positions.name으로 먼저 확인
      const positionText = user.positions?.name || user.position || "";
      if (positionText.includes("프리랜서")) {
        setIsFreelancer(true);
        return;
      }
      
      // user_permissions 테이블에서 확인
      try {
        const { data: permissionData, error: permissionError } = await supabase
          .from('user_permissions')
          .select('permission_type')
          .eq('user_id', user.id)
          .single();
        
        // 406 (Not Acceptable) 또는 PGRST116 (not found) 오류는 무시
        if (permissionError) {
          const status = (permissionError as any)?.status;
          if (permissionError.code !== 'PGRST116' && status !== 406) {
            console.error('권한 조회 오류:', permissionError);
          }
        }
        
        if (permissionData?.permission_type === 'freelancer') {
          setIsFreelancer(true);
        } else {
          setIsFreelancer(false);
        }
      } catch (error: any) {
        // 406 오류는 RLS 정책 문제일 수 있으므로 무시
        if (error?.status !== 406 && error?.code !== 'PGRST116') {
          console.error('권한 조회 오류:', error);
        }
        // 권한 확인 실패 시 position으로 판단
        setIsFreelancer(positionText.includes("프리랜서"));
      }
    };
    
    checkFreelancer();
  }, [user]);

  const [dashboardData, setDashboardData] = useState<DashboardData>({
    todayEmails: 0,
    pendingDocuments: 0,
    urgentDocuments: 0,
  });

  const [annualLeave, setAnnualLeave] = useState<AnnualLeaveStats | null>(null);
  const [annualLeaveLoading, setAnnualLeaveLoading] = useState(true);

  const formatDeadlineDisplay = (
    input: string | Date | null | undefined
  ): string | null => {
    if (!input) {
      return null;
    }

    const date = new Date(input);
    if (Number.isNaN(date.getTime())) {
      return null;
    }

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year} - ${month} - ${day}`;
  };


  // 온보딩 체크 비활성화
  // useEffect(() => {
  //   const checkOnboarding = async () => {
  //     if (isLoading || !user) {
  //       return;
  //     }

  //     // 마스터 어드민은 온보딩 체크 건너뛰기
  //     if (user.is_super_admin) {
  //       return;
  //     }

  //     try {
  //       const status = await checkOnboardingStatus(user.id);
  //       if (status && !status.completed) {
  //         router.push("/onboarding");
  //       }
  //     } catch (error) {
  //       logger.error("온보딩 체크 오류:", error);
  //     }
  //   };

  //   checkOnboarding();
  // }, [user, isLoading, router]);

  useEffect(() => {
    if (isLoading) {
      return;
    }
    if (!user) {
      const sessionData = localStorage.getItem("nms-user-session");
      if (!sessionData) {
        router.replace("/auth/login");
        return;
      }
    }
    
    // 교육원 담당자인지 확인
    const checkInstitutionManager = async () => {
      if (!user?.id) return;
      
      try {
        const { data: userData } = await supabase
          .from("users")
          .select("is_institution_manager")
          .eq("id", user.id)
          .single();
        
        if (userData?.is_institution_manager) {
          setIsInstitutionManager(true);
          router.replace("/institution-requests");
          return;
        }
      } catch (error) {
        logger.error("교육원 담당자 확인 오류:", error);
      }
    };
    
    // 원수사 지점 사용자는 로그인 시 바로 /sales로 리다이렉트
    if (user && user.branch === "원수사") {
      router.replace("/sales");
      return;
    }
    // 한평생교육지점 사용자는 로그인 시 바로 /crm으로 리다이렉트
    if (user && user.branch === "한평생교육지점") {
      router.replace("/crm");
      return;
    }
    
    // 교육원 담당자 확인
    if (user) {
      checkInstitutionManager();
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // 휴가 신청 데이터 가져오기
  useEffect(() => {
    const fetchVacationRequests = async () => {
      setVacationLoading(true);
      try {
        const data = await getApprovedVacationRequests();
        setVacationRequests(data);
      } catch (error) {
        logger.error("휴가 신청 데이터 가져오기 오류:", error);
      } finally {
        setVacationLoading(false);
      }
    };

    fetchVacationRequests();
  }, []);

  // 결재 대기 문서 수 가져오기
  useEffect(() => {
    const fetchPendingDocuments = async () => {
      if (!user?.id) return;

      try {
        const result = await getPendingApprovalDocuments(user.id, 1, 1);
        if (result.success && result.data) {
          setDashboardData((prev) => ({
            ...prev,
            pendingDocuments: result.data?.totalCount || 0,
          }));
        }
      } catch (error) {
        logger.error("결재 대기 문서 수 가져오기 오류:", error);
      }
    };

    const fetchUrgentDocuments = async () => {
      if (!user?.id) return;

      try {
        // 긴급 문서만 필터링하여 가져오기
        const result = await getPendingApprovalDocuments(user.id, 1, 100);
        if (result.success && result.data) {
          const urgentCount =
            result.data.documents?.filter(
              (doc: any) => doc.priority === "urgent"
            ).length || 0;

          setDashboardData((prev) => ({
            ...prev,
            urgentDocuments: urgentCount,
          }));
        }
      } catch (error) {
        logger.error("긴급 문서 수 가져오기 오류:", error);
      }
    };

    if (user) {
      fetchPendingDocuments();
      fetchUrgentDocuments();
    }

    // Supabase Realtime 연결 설정
    const channel = supabase
      .channel("vacation-updates")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "approval_documents",
        },
        (payload) => {
          // 전자결재 문서 변경 시 휴가 데이터 다시 가져오기
          const refetchVacationRequests = async () => {
            try {
              const data = await getApprovedVacationRequests();
              setVacationRequests(data);
            } catch (error) {
              logger.error("휴가 신청 데이터 다시 가져오기 오류:", error);
            }
          };
          refetchVacationRequests();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // 연차 정보 가져오기 (프리랜서는 제외)
  useEffect(() => {
    // 프리랜서인 경우 연차 정보 초기화
    if (isFreelancer) {
      setAnnualLeave(null);
      setAnnualLeaveLoading(false);
      return;
    }

    const fetchAnnualLeave = async () => {
      if (!user?.id) return;

      setAnnualLeaveLoading(true);
      try {
        const leaveData = await getUserAnnualLeave(user.id);
        setAnnualLeave(leaveData);
      } catch (error) {
        logger.error("연차 정보 가져오기 오류:", error);
        // 연차 정보가 없어도 에러로 처리하지 않고 기본값 설정
        setAnnualLeave({
          totalDays: 0,
          usedDays: 0,
          remainingDays: 0
        });
      } finally {
        setAnnualLeaveLoading(false);
      }
    };

    if (user && !isFreelancer) {
      fetchAnnualLeave();
      
      // 연차 정보를 30초마다 새로고침 (휴가신청서 승인 시 실시간 반영)
      const interval = setInterval(fetchAnnualLeave, 30000);
      return () => clearInterval(interval);
    }
  }, [user, isFreelancer]);

  // 게시글 실시간 알림
  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel("board-updates")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "posts",
        },
        (payload) => {
          logger.log("새 게시글 감지:", payload);

          // 새 게시글의 카테고리 확인
          const newPost = payload.new;
          if (newPost && newPost.category) {
            setNewPostsByCategory((prev) => ({
              ...prev,
              [newPost.category]: true,
            }));
            setHasNewPosts(true);
          }

          // 게시글 목록 새로고침
          const refetchPosts = async () => {
            try {
              const result = await getRecentPosts(20);
              if (result.success && result.posts) {
                setRecentPosts(result.posts);
              }
            } catch (error) {
              logger.error("게시글 새로고침 오류:", error);
            }
          };
          refetchPosts();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  // 페이지 포커스 시 알림 제거
  useEffect(() => {
    const handleFocus = () => {
      // 게시판 페이지에서 돌아왔을 때 알림 제거
      setHasNewPosts(false);
      setNewPostsByCategory({
        공지사항: false,
        "업무 공지": false,
        "회사 알림": false,
        일반: false,
      });
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        // 페이지가 다시 보이게 되었을 때 알림 제거
        setHasNewPosts(false);
        setNewPostsByCategory({
          공지사항: false,
          "업무 공지": false,
          "회사 알림": false,
          일반: false,
        });
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  // 업무협조요청 가져오기
  useEffect(() => {
    const fetchWorkCooperationRequests = async () => {
      if (!user) return;

      try {
        setWorkCooperationLoading(true);
        const result = await getWorkCooperationRequests(user.id);
        if (result.success && result.data) {
          // 더 유연한 필터링: 데드라인이 없거나 아직 지나지 않은 요청 표시
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          
          const filteredRequests = result.data.filter((request) => {
            // 데드라인이 없는 경우는 항상 표시
            if (!request.deadline_end && !request.deadline) return true;
            
            // deadline_end가 있으면 사용, 없으면 deadline 사용
            const deadlineDate = request.deadline_end || request.deadline;
            if (!deadlineDate) return true;
            
            const deadline = new Date(deadlineDate);
            deadline.setHours(0, 0, 0, 0);
            
            // 마감일이 오늘 이후인 것만 표시 (오늘 마감인 것도 포함)
            return deadline >= today;
          });
          
          // 최근 3개만 표시
          setWorkCooperationRequests(filteredRequests.slice(0, 3));
        }
      } catch (error) {
        logger.error("업무협조요청 조회 오류:", error);
      } finally {
        setWorkCooperationLoading(false);
      }
    };

    fetchWorkCooperationRequests();
  }, [user]);

  // 로컬 스토리지에서 알림 상태 로드
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedNotificationState = localStorage.getItem('salesConsultationNotificationShown');
      if (savedNotificationState === 'true') {
        setHasShownInitialNotification(true);
      }
    }
  }, []);

  // 상담게시판 요청 가져오기
  useEffect(() => {
    const fetchSalesConsultationRequests = async () => {
      if (!user) return;

      // 먼저 알림 권한 요청
      if ("Notification" in window && Notification.permission === "default") {
        console.log("알림 권한 요청 중...");
        try {
          const permission = await Notification.requestPermission();
          console.log("알림 권한 요청 결과:", permission);
        } catch (error) {
          console.error("알림 권한 요청 오류:", error);
        }
      }

      try {
        setSalesConsultationLoading(true);
        const isSuperAdmin = user.is_super_admin === true;
        const requests = await getSalesConsultationRequests(user.id, isSuperAdmin);
        setSalesConsultationRequests(requests);

        // 로컬 스토리지에서 알림 상태 확인
        const notificationShown = localStorage.getItem('salesConsultationNotificationShown') === 'true';
        
        // 실제 요청이 있고, 아직 알림을 보여주지 않았을 때만 알림 표시
        if (requests.length > 0 && !notificationShown) {
          
          // 약간의 지연을 두고 알림 표시
          setTimeout(() => {
            showSalesConsultationNotification(requests);
            // 알림 표시 상태를 로컬 스토리지에 저장
            localStorage.setItem('salesConsultationNotificationShown', 'true');
            setHasShownInitialNotification(true);
          }, 1000);
        } else if (notificationShown) {
          
        }
      } catch (error) {
        
        logger.error("상담게시판 요청 조회 오류:", error);
      } finally {
        setSalesConsultationLoading(false);
      }
    };

    fetchSalesConsultationRequests();
  }, [user]); // hasShownInitialNotification 의존성 제거

  // 상담게시판 브라우저 알림 표시
  const showSalesConsultationNotification = (requests: any[]) => {
    // 브라우저 알림 비활성화
    return;
    console.log("🔔 알림 표시 시도 - 요청 개수:", requests.length);
    console.log("🔔 알림 권한 상태:", Notification.permission);
    console.log("🔔 Notification API 지원:", "Notification" in window);
    
    if ("Notification" in window && Notification.permission === "granted") {
      try {
        console.log("🔔 알림 생성 시작");
        
        // 기존 알림 닫기
        if ((window as any).lastNotification) {
          (window as any).lastNotification.close();
        }
        
        const notification = new Notification("💬 상담게시판 요청", {
          body: `${requests.length}개의 새로운 상담 요청이 있습니다.`,
          icon: "/favicon.ico",
          tag: "sales-consultation-request",
          requireInteraction: true,
          silent: false,
          badge: "/favicon.ico",
        });

        // 전역 변수에 저장
        (window as any).lastNotification = notification;

        notification.onclick = () => {
          console.log("🔔 알림 클릭됨");
          window.focus();
          notification.close();
          // 상담게시판 페이지로 이동
          window.open('/sales-consultations', '_blank');
        };

        notification.onshow = () => {
          console.log("✅ 상담게시판 알림이 표시되었습니다");
        };

        notification.onerror = (error) => {
          console.error("❌ 상담게시판 알림 오류:", error);
        };

        notification.onclose = () => {
          console.log("🔔 알림이 닫혔습니다");
        };

        // 10초 후 자동으로 닫기
        setTimeout(() => {
          if (notification) {
            notification.close();
          }
        }, 10000);
        
        console.log("🔔 알림 생성 완료");
      } catch (error) {
        console.error("❌ 상담게시판 알림 생성 중 오류:", error);
      }
    } else if ("Notification" in window && Notification.permission === "default") {
      console.log("알림 권한 요청 중...");
      // 알림 권한 요청
      Notification.requestPermission().then((permission) => {
        console.log("알림 권한 요청 결과:", permission);
        if (permission === "granted") {
          showSalesConsultationNotification(requests);
        }
      });
    } else {
      console.log("알림 권한이 거부됨 또는 Notification API를 지원하지 않음");
    }
  };

  // 실제 매출 데이터 계산 (상반기/하반기)
  const calculateActualSales = async (year: number, period: "first_half" | "second_half") => {
    try {
      const { data: salesData, error } = await supabase
        .from("customers")
        .select("branch, payment_amount, created_at")
        .eq("customer_type", "계약고객")
        .not("payment_amount", "is", null);

      if (error) {
        logger.error("매출 계산 오류:", error);
        return null;
      }

      // 상반기/하반기 데이터 필터링
      const periodSales = salesData?.filter((item) => {
        const createdDate = new Date(item.created_at);
        const month = createdDate.getMonth() + 1; // 1-12월
        
        if (period === "first_half") {
          return createdDate.getFullYear() === year && month >= 1 && month <= 6;
        } else {
          return createdDate.getFullYear() === year && month >= 7 && month <= 12;
        }
      }) || [];

      const periodTotalSales = periodSales.reduce(
        (sum, item) => sum + (item.payment_amount || 0),
        0
      );

      const periodBranchSales: { [key: string]: number } = {};
      periodSales.forEach((item) => {
        const branch = item.branch || "미분류";
        periodBranchSales[branch] =
          (periodBranchSales[branch] || 0) + (item.payment_amount || 0);
      });

      return {
        periodTotalSales,
        periodBranchSales,
      };
    } catch (error) {
      logger.error("매출 계산 오류:", error);
      return null;
    }
  };

  // KPI 데이터 가져오기 (상반기/하반기)
  useEffect(() => {
    const fetchKPIData = async () => {
      try {
        setKpiLoading(true);

        // 현재 기간 감지 (10월 28일이므로 하반기)
        const currentMonth = new Date().getMonth() + 1;
        const currentPeriod = currentMonth <= 6 ? "first_half" : "second_half";

        // 실제 매출 데이터 계산
        const actualSales = await calculateActualSales(
          new Date().getFullYear(),
          currentPeriod
        );

        // 어드민과 동일한 쿼리 방식
        const { data, error } = await supabase
          .from("kpi_targets")
          .select("*")
          .eq("year", new Date().getFullYear())
          .eq("period", currentPeriod)
          .order("type", { ascending: false }) // total이 먼저 오도록
          .order("name");

        if (error) {
          logger.error("KPI 데이터 조회 오류:", error);
          // 테이블이 없을 경우 기본 데이터 생성
          const defaultData = await getDefaultKPIData(actualSales, currentPeriod);
          setKpiData(defaultData);
          setKpiLoading(false);
          return;
        }

        if (data && data.length > 0) {
          // 실제 상반기/하반기 매출 데이터로 current_amount 업데이트
          const updatedData = data.map((item) => {
            if (actualSales) {
              if (item.type === "total") {
                return {
                  ...item,
                  current_amount: actualSales.periodTotalSales,
                };
              } else if (item.type === "branch") {
                const periodBranchSales =
                  actualSales.periodBranchSales[item.name] || 0;
                return {
                  ...item,
                  current_amount: periodBranchSales,
                };
              }
            }
            return item;
          });
          setKpiData(updatedData);
          logger.log("메인 페이지 KPI 데이터 로드됨 (DB에서):", updatedData);
        } else {
          // 데이터가 없을 경우 기본 데이터 반환
          const defaultData = await getDefaultKPIData(actualSales, currentPeriod);
          setKpiData(defaultData);
          logger.log("메인 페이지 KPI 데이터 로드됨 (기본값):", defaultData);
        }
      } catch (error) {
        logger.error("KPI 데이터 가져오기 오류:", error);
      } finally {
        setKpiLoading(false);
      }
    };

    fetchKPIData();
  }, []);

  // 교육원 요청 데이터 가져오기 (담당자와 소속팀장에게만, 마스터는 모두)
  useEffect(() => {
    const fetchInstitutionRequests = async () => {
      if (!user?.id || !user?.name) {
        setInstitutionRequests([]);
        return;
      }

      try {
        setInstitutionRequestsLoading(true);

        // 관리자/마스터 여부 확인
        const isAdmin = user.is_admin === true;
        const isSuperAdmin = user.is_super_admin === true;
        const isMaster = isAdmin || isSuperAdmin;

        // user_permissions 테이블에서도 확인
        let hasMasterPermission = false;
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
            hasMasterPermission = 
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

        const isMasterUser = isMaster || hasMasterPermission;

        logger.log("교육원 요청 조회 시작:", {
          userId: user.id,
          userName: user.name,
          isAdmin,
          isSuperAdmin,
          isMaster,
          hasMasterPermission,
          isMasterUser
        });

        // 모든 요청 가져오기 (최근 50개)
        const { data: allRequests, error } = await supabase
          .from("institution_requests")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(50);

        if (error) {
          logger.error("교육원 요청 조회 오류:", error);
          console.error("교육원 요청 조회 오류 상세:", {
            code: error.code,
            message: error.message,
            details: error.details,
            hint: error.hint
          });
          setInstitutionRequests([]);
          return;
        }

        console.log("조회된 요청 수:", allRequests?.length || 0);
        console.log("조회된 요청들:", allRequests);
        
        logger.log("교육원 요청 조회 결과:", {
          totalCount: allRequests?.length || 0,
          isMasterUser,
          userName: user.name,
          requests: allRequests
        });

        if (!allRequests || allRequests.length === 0) {
          console.log("교육원 요청 데이터 없음 - 데이터베이스에 요청이 없거나 RLS 정책에 의해 필터링됨");
          logger.log("교육원 요청 데이터 없음");
          setInstitutionRequests([]);
          return;
        }

        // 매칭 로직 실행 (matched_manager와 matched_team_leader가 없는 경우 customers 데이터와 매칭)
        const matchedRequests = await Promise.all(
          allRequests.map(async (request) => {
            // 이미 매칭된 경우 그대로 반환
            if (request.matched_customer_id && request.matched_manager) {
              return request;
            }

            // customers 데이터에서 매칭 시도
            const normalizedRequestInstitution = normalizeInstitutionName(request.institution);
            const institutionNames = [request.institution, normalizedRequestInstitution].filter(Boolean);
            
            const { data: allCustomers, error: customerError } = await supabase
              .from("customers")
              .select("id, institution, customer_name, student_id, contact, manager, team")
              .in("institution", institutionNames);

            if (customerError || !allCustomers || allCustomers.length === 0) {
              return request;
            }

            // 연락처 매칭 (포맷팅 무시하고 숫자만 비교)
            const requestContactNumbers = request.contact.replace(/\D/g, "");
            
            const customerData = allCustomers.find((customer) => {
              const customerContactNumbers = (customer.contact || "").replace(/\D/g, "");
              const nameMatch = customer.customer_name === request.student_name;
              const contactMatch = customerContactNumbers === requestContactNumbers;
              
              // 이름과 연락처가 일치하면 매칭 (학생ID는 선택적)
              return nameMatch && contactMatch;
            });

            if (customerData) {
              // 매칭 정보 업데이트
              const teamLeader = getTeamLeader(customerData.manager || "");
              return {
                ...request,
                matched_customer_id: customerData.id,
                matched_manager: customerData.manager || null,
                matched_team_leader: teamLeader || null,
              };
            }

            return request;
          })
        );

        // 마스터는 모든 요청 표시, 일반 사용자는 담당자/소속팀장과 관련된 요청만 필터링
        let filteredRequests;
        if (isMasterUser) {
          filteredRequests = matchedRequests;
          logger.log("마스터 사용자 - 모든 요청 표시:", filteredRequests.length);
        } else {
          filteredRequests = matchedRequests.filter((request) => {
            // 담당자와 일치하는 경우
            const managerMatch = request.matched_manager === user.name;
            // 소속팀장과 일치하는 경우
            const teamLeaderMatch = request.matched_team_leader === user.name;
            
            if (managerMatch || teamLeaderMatch) {
              return true;
            }
            return false;
          });
          
          console.log("필터링 후 요청 수:", filteredRequests.length);
          logger.log("일반 사용자 - 필터링된 요청:", {
            filteredCount: filteredRequests.length,
            totalCount: matchedRequests.length,
            matchedManager: matchedRequests.filter(r => r.matched_manager === user.name).length,
            matchedTeamLeader: matchedRequests.filter(r => r.matched_team_leader === user.name).length,
            requestsWithManager: matchedRequests.filter(r => r.matched_manager).length,
            requestsWithTeamLeader: matchedRequests.filter(r => r.matched_team_leader).length
          });
        }

        // 담당자와 소속팀장 둘 다 메모가 있으면 메인 리스트에서 제외 (체크박스는 선택사항)
        const finalFilteredRequests = filteredRequests.filter((request) => {
          const hasBothNotes = 
            request.manager_note && 
            request.manager_note.trim() !== "" &&
            request.team_leader_note && 
            request.team_leader_note.trim() !== "";
          
          // 둘 다 메모가 있으면 제외 (체크박스는 확인하지 않음)
          if (hasBothNotes) {
            console.log("필터링 제외 요청 (메모만 확인):", {
              id: request.id,
              student_name: request.student_name,
              is_processed_by_manager: request.is_processed_by_manager,
              is_confirmed_by_team_leader: request.is_confirmed_by_team_leader,
              manager_note: request.manager_note,
              team_leader_note: request.team_leader_note
            });
            return false;
          }
          
          return true;
        });

        console.log("완료된 요청 필터링:", {
          beforeCount: filteredRequests.length,
          afterCount: finalFilteredRequests.length,
          filteredOut: filteredRequests.length - finalFilteredRequests.length,
          filteredRequests: filteredRequests.map(r => ({
            id: r.id,
            student_name: r.student_name,
            is_processed: r.is_processed_by_manager,
            is_confirmed: r.is_confirmed_by_team_leader,
            has_manager_note: !!(r.manager_note && r.manager_note.trim()),
            has_team_leader_note: !!(r.team_leader_note && r.team_leader_note.trim())
          }))
        });

        console.log("최종 설정될 요청 수:", finalFilteredRequests.length);
        setInstitutionRequests(finalFilteredRequests);
      } catch (error) {
        logger.error("교육원 요청 가져오기 오류:", error);
        setInstitutionRequests([]);
      } finally {
        setInstitutionRequestsLoading(false);
      }
    };

    if (user) {
      fetchInstitutionRequests();
    }
  }, [user]);

  // 메시지 자동 제거
  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => {
        setMessage(null);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [message]);

  // 최근 게시글 가져오기
  useEffect(() => {
    const fetchRecentPosts = async () => {
      try {
        setPostsLoading(true);

        const result = await getRecentPosts(20);

        if (result.success && result.posts) {
          setRecentPosts(result.posts);

          // 새 게시글 감지 (24시간 이내) - 카테고리별로
          const oneDayAgo = new Date();
          oneDayAgo.setDate(oneDayAgo.getDate() - 1);

          const newPostsByCategoryState: { [key: string]: boolean } = {
            공지사항: false,
            "업무 공지": false,
            "회사 알림": false,
          };

          result.posts.forEach((post) => {
            const isNew = new Date(post.created_at) > oneDayAgo;
            if (isNew) {
              if (post.category === "공지사항") {
                newPostsByCategoryState["공지사항"] = true;
              } else if (post.category === "업무 공지") {
                newPostsByCategoryState["업무 공지"] = true;
              } else if (post.category === "회사 알림") {
                newPostsByCategoryState["회사 알림"] = true;
              }
            }
          });

          setNewPostsByCategory(newPostsByCategoryState);
          setHasNewPosts(Object.values(newPostsByCategoryState).some((v) => v));
        } else {
        }
      } catch (error) {
      } finally {
        setPostsLoading(false);
      }
    };

    if (user) {
      logger.log("메인 페이지: 사용자 확인됨, 게시글 조회 시작");
      fetchRecentPosts();
    } else {
      logger.log("메인 페이지: 사용자 정보 없음");
    }
  }, [user]);

  // 최근 회의실 예약 가져오기
  useEffect(() => {
    const fetchRecentMeetingReservations = async () => {
      try {
        setMeetingReservationsLoading(true);
        const reservations = await getRecentMeetingReservations(3);
        setRecentMeetingReservations(reservations);
      } catch (error) {
        logger.error("메인 페이지: 회의실 예약 조회 중 오류:", error);
      } finally {
        setMeetingReservationsLoading(false);
      }
    };

    if (user) {
      fetchRecentMeetingReservations();
    }
  }, [user]);

  // 카테고리 변경 핸들러
  const handleCategoryChange = (category: string) => {
    setSelectedCategory(category);
  };

  // 게시글 클릭 핸들러
  const handlePostClick = (postId: string) => {
    console.log("회사알림 클릭됨:", postId);
    setSelectedPostId(postId);
    setIsModalOpen(true);
  };

  // 모달 닫기 핸들러
  const handleModalClose = () => {
    setIsModalOpen(false);
    setSelectedPostId(null);
  };

  // 카테고리별 게시글 필터링 (최대 5개만 표시)
  const filteredPosts = recentPosts
    .filter((post) => {
      return post.category === selectedCategory;
    })
    .slice(0, 5);

  const formatDate = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
    const weekday = weekdays[date.getDay()];
    const hours = date.getHours().toString().padStart(2, "0");
    const minutes = date.getMinutes().toString().padStart(2, "0");
    const seconds = date.getSeconds().toString().padStart(2, "0");

    return `${year}년 ${month}월 ${day}일 (${weekday}) ${hours}:${minutes}:${seconds}`;
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-300">인증 상태 확인 중...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-300">로그인 페이지로 이동 중...</p>
        </div>
      </div>
    );
  }

  // 원수사 지점 사용자는 메인 페이지를 보여주지 않고 바로 리다이렉트
  if (user && user.branch === "원수사") {
    // useEffect에서 리다이렉트 처리 중이므로 로딩 화면만 표시
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-300">페이지 이동 중...</p>
        </div>
      </div>
    );
  }

  // 한평생교육지점 사용자는 메인 페이지를 보여주지 않고 바로 리다이렉트
  if (user && user.branch === "한평생교육지점") {
    // useEffect에서 리다이렉트 처리 중이므로 로딩 화면만 표시
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-300">페이지 이동 중...</p>
        </div>
      </div>
    );
  }

  // 교육원 담당자는 메인 페이지를 보여주지 않고 바로 리다이렉트
  if (isInstitutionManager) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-300">페이지 이동 중...</p>
        </div>
      </div>
    );
  }

  if (isInstitutionManager) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-300">페이지 이동 중...</p>
        </div>
      </div>
    );
  }

  // 휴가 데이터를 날짜별로 그룹화
  const getVacationByDate = (date: Date) => {
    // 로컬 날짜 문자열 생성 (YYYY-MM-DD 형식)
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const dateStr = `${year}-${month}-${day}`;

    return vacationRequests.filter((vacation) => {
      const formData = vacation.form_data;
      // 다양한 날짜 필드명을 확인
      const startDate =
        formData?.startDate ||
        formData?.start_date ||
        formData?.leavePeriod_start;
      const endDate =
        formData?.endDate || formData?.end_date || formData?.leavePeriod_end;

      if (!startDate || !endDate) return false;

      // 날짜 문자열을 직접 비교
      return dateStr >= startDate && dateStr <= endDate;
    });
  };

  // 날짜 클릭 핸들러
  const handleDateClick = (date: Date) => {
    setSelectedDate(date);
  };

  // 현재 달력의 날짜들 생성
  const getCurrentMonthDates = (): Date[] => {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDate = new Date(firstDay);
    startDate.setDate(startDate.getDate() - firstDay.getDay());

    const dates: Date[] = [];
    for (let i = 0; i < 42; i++) {
      const date = new Date(startDate);
      date.setDate(startDate.getDate() + i);
      dates.push(date);
    }
    return dates;
  };

  // 이전 달로 이동
  const handlePrevMonth = () => {
    setCalendarDate(
      new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1)
    );
  };

  // 다음 달로 이동
  const handleNextMonth = () => {
    setCalendarDate(
      new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1)
    );
  };

  return (
    <MaintenanceGuard>
      <ThemeWrapper>
        <div className="min-h-screen bg-gray-50 dark:bg-gray-900 transition-colors duration-300">
          <Header />

        {/* 메시지 표시 */}
        {message && (
          <div
            className={`fixed top-20 left-1/2 transform -translate-x-1/2 z-50 px-6 py-3 rounded-lg shadow-lg ${
              message.type === "success"
                ? "bg-green-500 text-white"
                : "bg-red-500 text-white"
            }`}
          >
            {message.text}
          </div>
        )}

        <div className="max-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-7 gap-4 lg:gap-6">
          {/* 왼쪽 컬럼 - 사용자 정보 및 근태관리 */}
          <div className="lg:col-span-2 space-y-6">
            {/* 사용자 프로필 카드 */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-700">
              <div className="flex items-center space-x-4">
                <ProfileAvatar user={user} size="lg" showStatus={true} />
                <div className="flex-1">
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                    {user.name}{user.positions?.name || user.position ? ` ${user.positions?.name || user.position}` : ''}
                  </h3>
                  {/* 지점 정보 숨김 - 나중에 필요시 주석 해제
                  <p className="text-sm text-gray-600 dark:text-gray-300">{user.branch}</p>
                  */}
                  {user.team && (
                    <p className="text-sm text-gray-600 dark:text-gray-300">{user.team}</p>
                  )}
                </div>
                <Link
                  href="/profile"
                  className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm"
                >
                  프로필
                </Link>
              </div>

              <div className="mt-3">
                {/* 연차 정보 (프리랜서는 표시하지 않음) */}
                {!isFreelancer && (
                  <div className="p-3 rounded-xl ">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <span className="text-sm font-medium text-gray-700">
                          남은 연차
                        </span>
                  
                      </div>
                      {annualLeaveLoading ? (
                        <div className="animate-pulse bg-blue-200 h-6 w-16 rounded"></div>
                      ) : annualLeave ? (
                        <div className="flex items-baseline space-x-1">
                          <span className="text-sm text-gray-600 dark:text-gray-300">
                            {annualLeave.remainingDays}
                          </span>
                          <span className="text-sm text-gray-600 dark:text-gray-300">
                            / {annualLeave.totalDays}일
                          </span>
                        </div>
                      ) : (
                        <span className="text-sm text-gray-500">정보 없음</span>
                      )}
                    </div>
                  </div>
                )}

                {/* 기존 메일/문서 정보 */}
                <div className="flex justify-between items-center p-3">
                  <div className="flex items-center space-x-2 text-sm text-gray-600 dark:text-gray-300">
                    <Mail className="w-4 h-4" />
                    <span>오늘 온 메일</span>
                    <span className="font-semibold text-gray-900 dark:text-white">
                      {dashboardData.todayEmails}
                    </span>
                  </div>
                  <Link
                    href={(() => {
                      // 권한 체크: 경영지원본부는 직급과 관계없이 접근 가능, 대표이사도 접근 가능
                      const userLevel = user?.positions?.level ?? 0;
                      const hasApprovalPermission =
                        user?.branch === "경영지원본부" ||
                        user?.branch === "대표이사" ||
                        userLevel >= 6 ||
                        user?.name === "양병웅";

                      return hasApprovalPermission
                        ? "/approval?tab=pending-approvals"
                        : "/approval?tab=draft-box";
                    })()}
                    className="flex items-center space-x-2 text-sm text-gray-600 dark:text-gray-300 hover:text-blue-600 transition-colors cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    <span>결재할 문서</span>
                    <span
                      className={`font-semibold ${
                        dashboardData.urgentDocuments > 0
                          ? "text-red-600"
                          : "text-gray-900 dark:text-white"
                      }`}
                    >
                      {dashboardData.pendingDocuments}
                      {dashboardData.urgentDocuments > 0 && (
                        <span className="ml-2 text-xs bg-red-100 text-red-600 px-2 py-1 rounded-full">
                          긴급 {dashboardData.urgentDocuments}
                        </span>
                      )}
                    </span>
                  </Link>
                </div>
              </div>
            </div>

            {/* KPI 목표 */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700">
              <div className="p-6 border-b border-gray-100 dark:border-gray-700">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                    KPI 목표
                  </h3>
                  <div className="flex items-center space-x-2">
                    <Target className="w-4 h-4 text-blue-600" />
                    <span className="text-sm text-gray-600 dark:text-gray-300">
                      {new Date().getFullYear()}년 연 목표
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-6 space-y-6">
                {/* 전체 매출 목표 */}
                <div className="space-y-3 p-4 bg-gray-50 dark:bg-gray-700 rounded-xl border border-gray-200 dark:border-gray-600">
                  <div className="flex items-center space-x-2">
                    <DollarSign className="w-4 h-4 text-green-600" />
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                      전체 매출
                    </span>
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600 dark:text-gray-300">연 목표</span>
                      <span className="font-semibold text-gray-900 dark:text-white">
                        {kpiLoading ? (
                          <div className="animate-pulse bg-gray-200 h-4 w-24 rounded"></div>
                        ) : (
                          `${
                            kpiData[0]?.target_amount.toLocaleString("ko-KR") ||
                            0
                          }원`
                        )}
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 dark:bg-gray-600 rounded-full h-2">
                      <div
                        className="bg-green-500 h-2 rounded-full transition-all duration-300"
                        style={{
                          width: kpiLoading
                            ? "0%"
                            : `${Math.min(
                                ((kpiData[0]?.current_amount || 0) /
                                  (kpiData[0]?.target_amount || 1)) *
                                  100,
                                100
                              )}%`,
                        }}
                      ></div>
                    </div>
                    <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400">
                      <span>
                        {kpiLoading ? (
                          <div className="animate-pulse bg-gray-200 dark:bg-gray-600 h-3 w-20 rounded"></div>
                        ) : (
                          `${
                            kpiData[0]?.current_amount.toLocaleString(
                              "ko-KR"
                            ) || 0
                          }원`
                        )}
                      </span>
                      <span>
                        {kpiLoading ? (
                          <div className="animate-pulse bg-gray-200 dark:bg-gray-600 h-3 w-8 rounded"></div>
                        ) : (
                          `${Math.min(
                            ((kpiData[0]?.current_amount || 0) /
                              (kpiData[0]?.target_amount || 1)) *
                              100,
                            100
                          ).toFixed(0)}%`
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 지점별 매출 목표 */}
                <div>
                  <h4 className="text-md font-semibold text-gray-900 dark:text-white mb-4 flex items-center space-x-2">
                    <TrendingUp className="w-4 h-4 text-purple-600" />
                    <span>하반기 매출 합계</span>
                  </h4>
                  <div className="space-y-4">
                    {kpiLoading ? (
                      // 로딩 상태
                      <>
                        <div className="p-4 border border-gray-200 dark:border-gray-600 rounded-xl">
                          <div className="animate-pulse space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="h-4 bg-gray-200 dark:bg-gray-600 rounded w-16"></div>
                              <div className="h-3 bg-gray-200 dark:bg-gray-600 rounded w-8"></div>
                            </div>
                            <div className="h-3 bg-gray-200 dark:bg-gray-600 rounded w-full"></div>
                            <div className="h-2 bg-gray-200 dark:bg-gray-600 rounded w-full"></div>
                            <div className="flex justify-between">
                              <div className="h-3 bg-gray-200 dark:bg-gray-600 rounded w-20"></div>
                              <div className="h-3 bg-gray-200 dark:bg-gray-600 rounded w-8"></div>
                            </div>
                          </div>
                        </div>
                        <div className="p-4 border border-gray-200 dark:border-gray-600 rounded-xl">
                          <div className="animate-pulse space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="h-4 bg-gray-200 dark:bg-gray-600 rounded w-20"></div>
                              <div className="h-3 bg-gray-200 dark:bg-gray-600 rounded w-8"></div>
                            </div>
                            <div className="h-3 bg-gray-200 dark:bg-gray-600 rounded w-full"></div>
                            <div className="h-2 bg-gray-200 dark:bg-gray-600 rounded w-full"></div>
                            <div className="flex justify-between">
                              <div className="h-3 bg-gray-200 dark:bg-gray-600 rounded w-20"></div>
                              <div className="h-3 bg-gray-200 dark:bg-gray-600 rounded w-8"></div>
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      // 실제 데이터 - 전체 매출과 동일한 값 사용 (담당자별 매출 합계)
                      (() => {
                        // type === "total"인 항목 찾기 (담당자별 매출 합계가 이미 계산되어 있음)
                        const totalData = kpiData.find((item) => item.type === "total");
                        // 담당자별 목표 합계 계산 (하반기 목표)
                        const branchData = kpiData.filter((branch) => branch.type === "branch");
                        const totalBranchTarget = branchData.reduce((sum, branch) => sum + branch.target_amount, 0);
                        
                        // 전체 매출과 동일한 값 사용
                        const secondHalfSales = totalData?.current_amount || 0;
                        // 하반기 목표는 담당자별 목표 합계 또는 전체 매출의 목표 사용
                        const secondHalfTarget = totalBranchTarget > 0 ? totalBranchTarget : (totalData?.target_amount || 0);
                        
                        return (
                          <div className="p-4 border border-gray-200 dark:border-gray-600 rounded-xl">
                            <div className="flex items-center justify-between mb-3">
                              <h5 className="font-medium text-gray-900 dark:text-white">
                                하반기 매출
                              </h5>
                            </div>
                            <div className="space-y-2">
                              <div className="flex justify-between text-sm">
                                <span className="text-gray-600 dark:text-gray-300">매출 목표</span>
                                <span className="font-semibold text-gray-900 dark:text-white">
                                  {secondHalfTarget.toLocaleString("ko-KR")}
                                  원
                                </span>
                              </div>
                              <div className="w-full bg-gray-200 dark:bg-gray-600 rounded-full h-2">
                                <div
                                  className="bg-green-500 h-2 rounded-full transition-all duration-300"
                                  style={{
                                    width: `${Math.min(
                                      (secondHalfSales / secondHalfTarget) * 100,
                                      100
                                    )}%`,
                                  }}
                                ></div>
                              </div>
                              <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400">
                                <span>
                                  {secondHalfSales.toLocaleString("ko-KR")}
                                  원
                                </span>
                                <span>
                                  {Math.min(
                                    (secondHalfSales / secondHalfTarget) * 100,
                                    100
                                  ).toFixed(0)}
                                  %
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })()
                    )}
                  </div>
                </div>

                {/* 전체 진행률 요약 */}
                <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-gray-700 dark:to-gray-600 rounded-xl border border-blue-100 dark:border-gray-600">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-semibold text-gray-900 dark:text-white">
                        연간 목표 달성률
                      </h4>
                      <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">
                        {new Date().getFullYear()}년 1월 ~{" "}
                        {new Date().getMonth() + 1}월 누적
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
                        {kpiLoading ? (
                          <div className="animate-pulse bg-gray-200 dark:bg-gray-600 h-8 w-12 rounded"></div>
                        ) : (
                          `${Math.min(
                            ((kpiData[0]?.current_amount || 0) /
                              (kpiData[0]?.target_amount || 1)) *
                              100,
                            100
                          ).toFixed(0)}%`
                        )}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        연간 목표 대비 달성률
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 중앙 컬럼 - 전사게시판 */}
          <div className="lg:col-span-3 space-y-6">
            {/* 전사게시판 */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700">
              <div className="p-6 border-b border-gray-100 dark:border-gray-700">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                    전사게시판 최근글
                  </h3>
                  <div className="flex items-center space-x-3">
                    <Link
                      href="/board"
                      className="text-blue-600 hover:text-blue-700 text-sm font-medium transition-colors"
                    >
                      전체보기 →
                    </Link>
                  </div>
                </div>
              </div>

              {/* 탭 네비게이션 */}
              <div className="flex border-b border-gray-100 dark:border-gray-700">
                {["공지사항", "업무공지", "회사 알림"].map((displayTab) => {
                  const actualTab =
                    displayTab === "업무공지" ? "업무 공지" : displayTab;
                  return (
                    <button
                      key={displayTab}
                      onClick={() => handleCategoryChange(actualTab)}
                      className={`flex-1 py-3 px-4 text-sm font-medium transition-colors relative ${
                        selectedCategory === actualTab
                          ? "text-blue-600 border-b-2 border-blue-600"
                          : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                      }`}
                    >
                      {displayTab}
                      {newPostsByCategory[actualTab] && (
                        <span className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full"></span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* 게시글 목록 */}
              <div className="p-6 space-y-3">
                {postsLoading ? (
                  <div className="text-center py-8">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
                    <p className="text-gray-500 dark:text-gray-400 text-sm">
                      게시글을 불러오는 중...
                    </p>
                  </div>
                ) : filteredPosts.length > 0 ? (
                  filteredPosts.map((post, index) => {
                    const date = new Date(post.created_at);
                    const formattedDate = `${date.getFullYear()}-${String(
                      date.getMonth() + 1
                    ).padStart(2, "0")}-${String(date.getDate()).padStart(
                      2,
                      "0"
                    )} ${String(date.getHours()).padStart(2, "0")}:${String(
                      date.getMinutes()
                    ).padStart(2, "0")}`;

                    return (
                      <div key={post.id}>
                        {selectedCategory === "회사 알림" ? (
                          <div 
                            className="group cursor-pointer p-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                            onClick={() => handlePostClick(post.id)}
                          >
                            <div className="flex items-start justify-between">
                              <div className="flex-1 min-w-0">
                                <h4 className="text-sm font-medium text-gray-900 dark:text-white group-hover:text-blue-600 transition-colors line-clamp-1 leading-relaxed mb-2">
                                  {post.content
                                    .replace(/<[^>]*>/g, "")
                                    .substring(0, 100) +
                                  (post.content.length > 100 ? "..." : "")}
                                </h4>
                                  <div className="flex items-center space-x-2 text-xs text-gray-500">
                                    <span className="font-medium text-gray-700">
                                      {post.author}
                                    </span>
                                    {post.position && (
                                      <>
                                        <span className="text-gray-400">•</span>
                                        <span className="text-gray-600 dark:text-gray-300">{post.position}</span>
                                      </>
                                    )}
                                    <span className="text-gray-400">•</span>
                                    <span>{formattedDate}</span>
                                  </div>
                              </div>
                              <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-blue-600 transition-colors flex-shrink-0 ml-2 mt-1" />
                            </div>
                          </div>
                        ) : (
                          <Link href={`/board/${post.id}`}>
                            <div className="group cursor-pointer p-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors">
                              <div className="flex items-start justify-between">
                                <div className="flex-1 min-w-0">
                                  <h4 className="text-sm font-medium text-gray-900 dark:text-white group-hover:text-blue-600 transition-colors line-clamp-1 leading-relaxed mb-2">
                                    {post.title}
                                  </h4>
                                  <div className="flex items-center space-x-2 text-xs text-gray-500">
                                    <span className="font-medium text-gray-700">
                                      {post.author}
                                    </span>
                                    {post.position && (
                                      <>
                                        <span className="text-gray-400">•</span>
                                        <span className="text-gray-600 dark:text-gray-300">{post.position}</span>
                                      </>
                                    )}
                                    <span className="text-gray-400">•</span>
                                    <span>{formattedDate}</span>
                                  </div>
                                </div>
                                <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-blue-600 transition-colors flex-shrink-0 ml-2 mt-1" />
                              </div>
                            </div>
                          </Link>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="text-center py-8">
                    <FileText className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
                    <p className="text-gray-500 dark:text-gray-400 text-sm">
                      {selectedCategory} 카테고리의 게시글이 없습니다.
                    </p>
                    <p className="text-gray-400 dark:text-gray-500 text-xs mt-1">
                      첫 번째 게시글을 작성해보세요!
                    </p>
                  </div>
                )}
              </div>

              {/* 더보기 버튼 */}
              {filteredPosts.length > 0 && (
                <div className="p-4 border-t border-gray-100 dark:border-gray-700">
                  <Link
                    href="/board"
                    className="w-full bg-gray-50 dark:bg-gray-700 hover:bg-gray-100 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 py-3 px-4 rounded-xl text-sm font-medium transition-colors flex items-center justify-center space-x-2"
                  >
                    <span>더 많은 게시글 보기</span>
                    <ChevronRight className="w-4 h-4" />
                  </Link>
                </div>
              )}
            </div>
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-700">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center space-x-2">
                  <Calendar className="w-5 h-5" />
                  <span>
                    {calendarDate.getFullYear()}.
                    {(calendarDate.getMonth() + 1).toString().padStart(2, "0")}
                  </span>
                </h3>
                <div className="flex space-x-1">
                  <button
                    onClick={handlePrevMonth}
                    className="w-8 h-8 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center justify-center transition-colors"
                  >
                    ‹
                  </button>
                  <button
                    onClick={handleNextMonth}
                    className="w-8 h-8 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center justify-center transition-colors"
                  >
                    ›
                  </button>
                </div>
              </div>

              {/* 요일 헤더 */}
              <div className="grid grid-cols-7 gap-1 mb-2">
                {["일", "월", "화", "수", "목", "금", "토"].map((day) => (
                  <div
                    key={day}
                    className="text-center text-xs font-medium text-gray-500 dark:text-gray-400 py-2"
                  >
                    {day}
                  </div>
                ))}
              </div>

              {/* 캘린더 그리드 */}
              <div className="grid grid-cols-7 gap-1">
                {getCurrentMonthDates().map((date, i) => {
                  const isCurrentMonth =
                    date.getMonth() === calendarDate.getMonth();
                  const isToday =
                    date.toDateString() === new Date().toDateString();
                  const vacations = getVacationByDate(date);
                  const vacationCount = vacations.length;
                  const isPastDate =
                    date < new Date(new Date().setHours(0, 0, 0, 0));
                  const isSelected =
                    selectedDate &&
                    date.toDateString() === selectedDate.toDateString();

                  return (
                    <div
                      key={i}
                      className={`rounded-lg flex flex-col items-center justify-center text-xs font-medium cursor-pointer transition-colors relative ${
                        isSelected
                          ? "bg-blue-500 dark:bg-gray-600 text-white"
                          : isToday
                          ? "bg-blue-500 text-white"
                          : isPastDate
                          ? "text-gray-400 dark:text-gray-500"
                          : isCurrentMonth
                          ? "text-gray-900 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-700"
                          : "text-gray-400 dark:text-gray-500"
                      }`}
                      style={{ aspectRatio: "9 / 6 auto" }}
                      title={
                        vacationCount > 0
                          ? vacations
                              .map(
                                (v) =>
                                  `${v.applicant_name}: ${
                                    v.form_data?.reason || "휴가"
                                  }`
                              )
                              .join("\n")
                          : ""
                      }
                      onClick={() => handleDateClick(date)}
                    >
                      <span>{date.getDate()}</span>
                      {vacationCount > 0 && (
                        <div className="absolute top-1 right-1 text-xs font-bold text-white bg-gray-500 rounded-full w-4 h-4 flex items-center justify-center">
                          {vacationCount}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {vacationRequests.length > 0 && (
                <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-700">
                  <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-3 flex items-center space-x-2">
                    
                    <span>전체 휴가 일정</span>
                  </h4>
                  <div className="space-y-2 ">
                    {vacationRequests
                      .filter((vacation) => {
                        // 오늘 일정만 표시
                        const startDate =
                          vacation.form_data?.startDate ||
                          vacation.form_data?.start_date ||
                          vacation.form_data?.leavePeriod_start;
                        const endDate =
                          vacation.form_data?.endDate ||
                          vacation.form_data?.end_date ||
                          vacation.form_data?.leavePeriod_end;

                        if (!startDate || !endDate) return false;

                        const today = new Date();
                        today.setHours(0, 0, 0, 0);

                        const vacationStart = new Date(startDate);
                        const vacationEnd = new Date(endDate);
                        vacationStart.setHours(0, 0, 0, 0);
                        vacationEnd.setHours(0, 0, 0, 0);

                        // 오늘 날짜가 휴가 기간에 포함되는지 확인
                        return vacationStart <= today && vacationEnd >= today;
                      })
                      .map((vacation, index) => {
                        const startDate =
                          vacation.form_data?.startDate ||
                          vacation.form_data?.start_date ||
                          vacation.form_data?.leavePeriod_start;
                        const endDate =
                          vacation.form_data?.endDate ||
                          vacation.form_data?.end_date ||
                          vacation.form_data?.leavePeriod_end;
                        const reason = vacation.form_data?.reason || "휴가";
                        const leaveType =
                          vacation.form_data?.leaveType || "연차";

                        const isPastVacation =
                          endDate &&
                          new Date(endDate) <
                            new Date(new Date().setHours(0, 0, 0, 0));
                        const isCurrentVacation =
                          startDate &&
                          endDate &&
                          new Date(startDate) <= new Date() &&
                          new Date(endDate) >= new Date();

                        return (
                          <div
                            key={index}
                            className={`flex items-center justify-between p-3 rounded-lg border ${
                              isCurrentVacation
                                ? "bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-700"
                                : isPastVacation
                                ? "bg-gray-50 dark:bg-gray-700 border-gray-200 dark:border-gray-600"
                                : "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-700"
                            }`}
                          >
                            <div className="flex items-center space-x-3">
                              <div
                                className={`w-3 h-3 rounded-full ${
                                  isCurrentVacation
                                    ? "bg-blue-500"
                                    : isPastVacation
                                    ? "bg-gray-400"
                                    : "bg-green-500"
                                }`}
                              ></div>
                              <div>
                                <div className="flex items-center space-x-2">
                                  <span
                                    className={`text-sm font-medium ${
                                      isPastVacation
                                        ? "text-gray-500 dark:text-gray-400"
                                        : "text-gray-900 dark:text-white"
                                    }`}
                                  >
                                    {vacation.applicant_name}
                                  </span>
                                  <span
                                    className={`text-xs px-2 py-1 rounded ${
                                      isCurrentVacation
                                        ? "bg-blue-50 dark:bg-blue-800 text-blue-600 dark:text-blue-300"
                                        : isPastVacation
                                        ? "bg-gray-50 dark:bg-gray-600 text-gray-500 dark:text-gray-300"
                                        : "bg-green-50 dark:bg-green-800 text-green-600 dark:text-green-300"
                                    }`}
                                  >
                                    {leaveType}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                {startDate} ~ {endDate}
                              </div>
                              {isCurrentVacation && (
                                <div className="text-xs text-blue-600 dark:text-blue-400 font-medium mt-1">
                                  진행중
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
              {/* 선택된 날짜의 일정 표시 */}
              {selectedDate && (
                <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
                  <div className="flex items-center space-x-2 mb-3">
                    <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                    <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300">
                      {selectedDate.getMonth() + 1}월 {selectedDate.getDate()}일
                      일정
                    </h4>
                  </div>

                  {getVacationByDate(selectedDate).length > 0 ? (
                    <div className="space-y-2">
                      {getVacationByDate(selectedDate).map(
                        (vacation, index) => {
                          const leaveType =
                            vacation.form_data?.leaveType || "연차";
                          const reason = vacation.form_data?.reason || "휴가";

                          return (
                            <div
                              key={index}
                              className="flex items-center justify-between py-2 px-3 bg-gray-50 dark:bg-gray-700 rounded-lg"
                            >
                              <div className="flex items-center space-x-2">
                                <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                                <span className="text-sm font-medium text-gray-900 dark:text-white">
                                  {vacation.applicant_name}
                                </span>
                                <span className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-600 px-2 py-1 rounded">
                                  {leaveType}
                                </span>
                              </div>
                            </div>
                          );
                        }
                      )}
                    </div>
                  ) : (
                    <div className="text-center py-4 text-gray-500 dark:text-gray-400 text-sm">
                      등록된 일정이 없습니다.
                    </div>
                  )}
                </div>
              )}

              {/* 휴가 일정 목록 */}
            </div>
          </div>

          {/* 오른쪽 컬럼 - 요청 목록 */}
          <div className="lg:col-span-2 space-y-6">
            {/* 업무협조요청 카드 */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-700">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                  업무협조요청
                </h3>
                <div className="flex items-center space-x-2 sm:space-x-3">
                  {/* 데드라인 알림 */}
                  {user && <DeadlineAlert userId={user.id} />}
                  <Link
                    href="/work-cooperation"
                    className="text-sm text-blue-600 hover:text-blue-800 transition-colors whitespace-nowrap"
                  >
                    전체보기
                  </Link>
                </div>
              </div>

              <div className="space-y-4">
                {workCooperationLoading ? (
                  <div className="text-center py-4">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600 mx-auto mb-2"></div>
                    <p className="text-gray-500 text-sm">
                      요청을 불러오는 중...
                    </p>
                  </div>
                ) : workCooperationRequests.length > 0 ? (
                  workCooperationRequests.map((request) => {
                    // 마감일 표시 로직 개선: deadline_end가 없으면 deadline 필드 사용
                    let daysLeft: number | null = null;
                    let deadlineDisplay: string | null = null;

                    const deadlineSource = request.deadline_end || request.deadline;
                    if (deadlineSource) {
                      const deadlineDate = new Date(deadlineSource);
                      if (!Number.isNaN(deadlineDate.getTime())) {
                        deadlineDisplay = formatDeadlineDisplay(deadlineDate);
                        daysLeft = Math.ceil(
                          (deadlineDate.getTime() - new Date().getTime()) /
                          (1000 * 60 * 60 * 24)
                        );
                      }
                    }

                    let daysLeftLabel: string | null = null;
                    let deadlineBadgeText: string | null = null;
                    if (typeof daysLeft === "number") {
                      if (daysLeft > 0) {
                        daysLeftLabel = `D-${daysLeft}`;
                        deadlineBadgeText = `${daysLeft}일 남음`;
                      } else if (daysLeft === 0) {
                        daysLeftLabel = "D-DAY";
                        deadlineBadgeText = "오늘 마감";
                      } else {
                        daysLeftLabel = `D+${Math.abs(daysLeft)}`;
                        deadlineBadgeText = `${Math.abs(daysLeft)}일 경과`;
                      }
                    }

                    return (
                      <div
                        key={request.id}
                        className="group cursor-pointer p-3 rounded-lg border border-gray-200 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <h4 className="text-sm font-medium text-gray-900 dark:text-white group-hover:text-blue-600 transition-colors line-clamp-2 leading-relaxed mb-2">
                              {request.title}
                            </h4>
                            <div className="flex items-center flex-wrap gap-2 text-xs text-gray-500 mb-1">
                              <span className="font-medium text-gray-700">
                                {request.requester_name}
                              </span>
                              {deadlineDisplay && (
                                <>
                                  <span className="text-gray-400">•</span>
                                  <span>
                                    마감일 : {deadlineDisplay}
                                    {daysLeftLabel ? ` (${daysLeftLabel})` : ""}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center space-x-2 flex-shrink-0">
                            {deadlineBadgeText && daysLeft !== null && daysLeft <= 3 && daysLeft > 0 && (
                              <span
                                className="inline-flex items-center justify-center px-2.5 py-1 rounded-md text-[0.65rem] font-semibold tracking-tight"
                                style={{
                                  backgroundColor: "#fff8e1",
                                  color: "#f57c00",
                                  border: "1px solid #ffe0b2",
                                  minWidth: "48px"
                                }}
                              >
                                {deadlineBadgeText}
                              </span>
                            )}
                            <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-blue-600 transition-colors flex-shrink-0" />
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="text-center py-4">
                    <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-2">
                      📋
                    </div>
                    <p className="text-sm text-gray-500">
                      업무협조요청이 없습니다
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* 상담게시판 요청 카드 */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-700">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                  상담게시판 요청
                </h3>
                <Link
                  href="/sales-consultations"
                  className="text-sm text-blue-600 hover:text-blue-800 transition-colors"
                >
                  전체보기
                </Link>
              </div>

              {salesConsultationLoading ? (
                <div className="text-center py-4">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600 mx-auto mb-2"></div>
                  <p className="text-gray-500 text-sm">
                    상담 요청을 불러오는 중...
                  </p>
                </div>
              ) : salesConsultationRequests.length > 0 ? (
                <div className="flex items-center space-x-3 p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                    💬
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-blue-900">
                      상담게시판에 새로운 요청이 있습니다
                    </p>
                    <p className="text-xs text-blue-600 mt-1">
                      {salesConsultationRequests.length}개의 요청이 대기중입니다
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-blue-400" />
                </div>
              ) : (
                <div className="text-center py-4">
                  <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-2">
                    💬
                  </div>
                  <p className="text-sm text-gray-500">
                    상담 요청이 없습니다
                  </p>
                </div>
              )}
            </div>

            {/* 교육원 요청 */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700">
              <Link 
                href="/institution-requests" 
                className="block p-6 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors duration-200 border-b border-gray-100 dark:border-gray-700"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                 
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                        교육원 요청
                      </h3>
                     
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-gray-400" />
                </div>
              </Link>
              
              {/* 요청 리스트 (담당자와 소속팀장에게만 표시, 마스터는 모두) */}
              {institutionRequests.length > 0 && (
                <div className="p-6 space-y-3">
                  <h4 className="text-sm font-semibold text-gray-900 dark:text-white">
                    {user?.is_admin || user?.is_super_admin ? "교육원 요청" : "내 담당 요청"}
                  </h4>
                  <div className="space-y-2">
                    {institutionRequestsLoading ? (
                      <div className="animate-pulse space-y-2">
                        <div className="h-16 bg-gray-200 dark:bg-gray-700 rounded"></div>
                        <div className="h-16 bg-gray-200 dark:bg-gray-700 rounded"></div>
                      </div>
                    ) : (
                      <>
                        {institutionRequests.slice(0, 3).map((request) => (
                          <Link
                            key={request.id}
                            href="/institution-requests"
                            className="block p-4 border border-gray-200 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                          >
                            <div className="flex items-start justify-between">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center space-x-2 mb-2">
                                  <span className="text-sm font-medium text-gray-900 dark:text-white">
                                    {request.institution}
                                  </span>
                                  {request.matched_manager === user?.name && (
                                    <span className="px-2 py-0.5 text-xs font-medium bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 rounded">
                                      담당자
                                    </span>
                                  )}
                                  {request.matched_team_leader === user?.name && (
                                    <span className="px-2 py-0.5 text-xs font-medium bg-purple-100 dark:bg-purple-900 text-purple-700 dark:text-purple-300 rounded">
                                      소속팀장
                                    </span>
                                  )}
                                </div>
                                <div className="text-sm text-gray-600 dark:text-gray-400">
                                  <span className="font-medium">{request.student_name}</span>
                                  <span className="mx-2">·</span>
                                  <span>{request.student_id}</span>
                                </div>
                                {request.request_content && (
                                  <p className="text-xs font-medium text-gray-900 dark:text-white mt-1 line-clamp-1">
                                    {request.request_content}
                                  </p>
                                )}
                              </div>
                              <div className="text-xs text-gray-400 dark:text-gray-500 ml-4">
                                {new Date(request.created_at).toLocaleDateString("ko-KR", {
                                  month: "short",
                                  day: "numeric",
                                })}
                              </div>
                            </div>
                          </Link>
                        ))}
                        {institutionRequests.length > 3 && (
                          <Link
                            href="/institution-requests"
                            className="block p-4 border border-gray-200 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors text-center"
                          >
                            <span className="text-sm font-medium text-blue-600 dark:text-blue-400">
                              +{institutionRequests.length - 3}개 더 보기
                            </span>
                          </Link>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
              {!institutionRequestsLoading && institutionRequests.length === 0 && user && (
                <div className="p-6 text-center text-sm text-gray-500 dark:text-gray-400">
                  {(user?.is_admin || user?.is_super_admin) ? "요청이 없습니다" : "담당 요청이 없습니다"}
                </div>
              )}
            </div>

            {/* 회의 알림 */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-700">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                  회의 알림
                </h3>
                <Link
                  href="/meeting-rooms"
                  className="text-sm text-blue-600 hover:text-blue-800 transition-colors"
                >
                  전체보기
                </Link>
              </div>

              <div className="space-y-4">
                {meetingReservationsLoading ? (
                  <div className="text-center py-4">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600 mx-auto mb-2"></div>
                    <p className="text-gray-500 text-sm">
                      알림을 불러오는 중...
                    </p>
                  </div>
                ) : (
                  <>
                    {/* 회의실 예약 알림 */}
                    {recentMeetingReservations.length > 0 ? (
                      recentMeetingReservations.map((reservation) => {
                        const startTime = new Date(reservation.start_time);
                        const endTime = new Date(reservation.end_time);
                        const timeString = `${startTime
                          .getHours()
                          .toString()
                          .padStart(2, "0")}:${startTime
                          .getMinutes()
                          .toString()
                          .padStart(2, "0")} - ${endTime
                          .getHours()
                          .toString()
                          .padStart(2, "0")}:${endTime
                          .getMinutes()
                          .toString()
                          .padStart(2, "0")}`;
                        const dateString = `${
                          startTime.getMonth() + 1
                        }-${startTime
                          .getDate()
                          .toString()
                          .padStart(2, "0")} ${timeString}`;

                        const colorClass = getDepartmentColor(
                          reservation.meeting_rooms.name
                        );

                        return (
                          <div
                            key={reservation.id}
                            className="flex items-start space-x-3 group cursor-pointer"
                          >
                            <div
                              className={`w-8 h-8 ${colorClass} rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0`}
                            >
                              📅
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm text-gray-900 dark:text-white group-hover:text-blue-600 transition-colors line-clamp-2">
                                [회의 예약] {reservation.title} -{" "}
                                {normalizeRoomName(reservation.meeting_rooms.name)}
                              </p>
                              <div className="flex items-center space-x-2 mt-1">
                                <span className="text-xs text-gray-500">
                                  {reservation.meeting_rooms.location}
                                </span>
                              </div>
                              <span className="text-xs text-gray-500">
                                {dateString}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-center py-4">
                        <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-2">
                          📅
                        </div>
                        <p className="text-sm text-gray-500">
                          예정된 회의실 예약이 없습니다
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

        {/* 게시판 상세 모달 */}
        <BoardDetailModal
          isOpen={isModalOpen}
          onClose={handleModalClose}
          postId={selectedPostId}
        />
      </div>
      </ThemeWrapper>
    </MaintenanceGuard>
  );
}
