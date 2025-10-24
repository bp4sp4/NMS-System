"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState, useRef, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { logger } from "@/lib/logger";
import Header from "@/components/Navigation";
import { motion, AnimatePresence } from "framer-motion";
import styles from "./page.module.css";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";
import { Bar } from "react-chartjs-2";

// Chart.js 등록
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
);

interface RankingData {
  rank: number;
  branch: string;
  team: string;
  manager: string;
  managerAvatar?: string;
  totalPaymentAmount: number;
  totalCommission: number;
  customerCount: number;
  previousRank?: number;
  rankChange?: number;
  amountChange?: number;
}

interface BranchRankingData {
  rank: number;
  branch: string;
  totalPaymentAmount: number;
  totalCommission: number;
  customerCount: number;
}

interface FilterState {
  year: string;
  branch: string;
  month: string;
  team: string;
  searchName: string;
}

export default function RankingPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [individualRankingData, setIndividualRankingData] = useState<
    RankingData[]
  >([]);
  const [branchRankingData, setBranchRankingData] = useState<
    BranchRankingData[]
  >([]);

  // 사이드바 상태
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [selectedManager, setSelectedManager] = useState<RankingData | null>(
    null
  );
  const [monthlyData, setMonthlyData] = useState<
    { month: string; amount: number }[]
  >([]);
  const [isUpdating, setIsUpdating] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [connectionStable, setConnectionStable] = useState(false);
  const [connectionDebounceTimer, setConnectionDebounceTimer] =
    useState<NodeJS.Timeout | null>(null);
  const [connectionAttempts, setConnectionAttempts] = useState(0);
  const [maxConnectionAttempts] = useState(3);
  const [rankChanges, setRankChanges] = useState<{
    [key: string]: "up" | "down" | "same" | "new";
  }>({});
  const [priceChanges, setPriceChanges] = useState<{
    [key: string]: "up" | "down" | "same";
  }>({});
  const [previousData, setPreviousData] = useState<RankingData[]>([]);
  const previousDataRef = useRef<RankingData[]>([]);

  // 로컬 스토리지에서 이전 데이터 복원
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const savedData = localStorage.getItem("ranking_previous_data");
        if (savedData) {
          const parsedData = JSON.parse(savedData);
          previousDataRef.current = parsedData;
          setPreviousData(parsedData);
          logger.log(
            "로컬 스토리지에서 이전 데이터 복원:",
            parsedData.length,
            "개"
          );
        }
      } catch (error) {
        logger.error("로컬 스토리지 데이터 복원 오류:", error);
      }
    }
  }, []);
  const [backgroundPulse, setBackgroundPulse] = useState<
    "up" | "down" | "new" | null
  >(null);
  const [animatingItems, setAnimatingItems] = useState<{
    [key: string]: "up" | "down" | "new" | null;
  }>({});
  const [lastUpdateTime, setLastUpdateTime] = useState<Date | null>(null);
  const [forceUpdate, setForceUpdate] = useState(0);
  const [managerLastUpdate, setManagerLastUpdate] = useState<{
    [key: string]: Date;
  }>({});
  const animationTimerRef = useRef<NodeJS.Timeout | null>(null);

  // 페이지네이션 상태
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [serverAnimations, setServerAnimations] = useState<{
    [key: string]: {
      type: "rank_change" | "price_change";
      direction: "up" | "down" | "new" | "same";
      expiresAt: string;
    };
  }>({});

  // 목표 달성률 계산
  const calculateGoalProgress = () => {
    const totalAmount = filteredBranchData.reduce(
      (sum, item) => sum + item.totalPaymentAmount,
      0
    );
    const goalAmount = 30000000; // 30억원
    const progressPercentage = Math.min(
      100,
      Math.round((totalAmount / goalAmount) * 100)
    );
    return progressPercentage;
  };

  // 상대적 시간 계산 함수
  const getRelativeTime = (timestamp: Date) => {
    const now = new Date();
    const diff = now.getTime() - timestamp.getTime();
    const minutes = Math.floor(diff / (1000 * 60));
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));

    if (minutes < 1) return "방금 전";
    if (minutes < 60) return `${minutes}분 전`;
    if (hours < 24) return `${hours}시간 전`;
    if (days < 7) return `${days}일 전`;
    return timestamp.toLocaleDateString("ko-KR");
  };

  const [individualFilters, setIndividualFilters] = useState<FilterState>({
    year: "",
    branch: "전체 지점",
    month: "",
    team: "전체",
    searchName: "",
  });

  const [branchFilters, setBranchFilters] = useState<FilterState>({
    year: "",
    branch: "전체 지점",
    month: "",
    team: "전체",
    searchName: "",
  });

  const [branchPeriodFilter, setBranchPeriodFilter] = useState<
    "월" | "반기" | "년"
  >("월");
  
  // 년도 옵션 상태
  const [yearOptions, setYearOptions] = useState<number[]>([]);

  // 슬라이딩 효과를 위한 ref
  const tabsRef = useRef<HTMLDivElement>(null);

  // 슬라이딩 효과 함수
  const updateSliderPosition = (activeIndex: number) => {
    if (tabsRef.current) {
      const tabsContainer = tabsRef.current;
      const tabWidth = 86; // 탭 너비
      const gap = 0; // 탭 간격 (붙어있는 느낌)
      const translateX = activeIndex * (tabWidth + gap);

      tabsContainer.style.setProperty("--slider-transform", `${translateX}px`);
    }
  };

  // 필터 변경 시 슬라이딩 효과 적용
  const handlePeriodFilterChange = (period: "월" | "반기" | "년") => {
    setBranchPeriodFilter(period);
    const index = period === "월" ? 0 : period === "반기" ? 1 : 2;
    updateSliderPosition(index);
  };

  // 그래프 데이터 준비
  const getChartData = () => {
    const chartData = filteredBranchData.slice(0, 8);

    return {
      labels: chartData.map((item) => item.branch),
      datasets: [
        {
          label: "매출액 (원)",
          data: chartData.map((item) => item.totalPaymentAmount),
          backgroundColor: [
            "#007aff",
            "#34c759",
            "#ff9500",
            "#ff3b30",
            "#af52de",
            "#5ac8fa",
            "#ffcc00",
            "#ff6b6b",
          ],
          borderColor: [
            "#005ecb",
            "#2fb344",
            "#e6850e",
            "#e02d2d",
            "#9a3fd1",
            "#4fb3d9",
            "#e6b800",
            "#ff5252",
          ],
          borderWidth: 1,
          borderRadius: 10,
          borderSkipped: false,
        },
      ],
    };
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false,
      },
      title: {
        display: true,
        text: `${branchPeriodFilter}별 지점 매출 비교`,
        font: {
          size: 16,
          weight: "bold" as const,
          family:
            "Pretendard, -apple-system, BlinkMacSystemFont, system-ui, Roboto, sans-serif",
        },
        color: "#191f28",
        padding: {
          bottom: 20,
        },
      },
      tooltip: {
        backgroundColor: "rgba(0, 0, 0, 0.8)",
        titleColor: "#ffffff",
        bodyColor: "#ffffff",
        borderColor: "#e5e8eb",
        borderWidth: 1,
        cornerRadius: 12,
        padding: 12,
        titleFont: {
          size: 14,
          weight: "bold" as const,
        },
        bodyFont: {
          size: 13,
          weight: "normal" as const,
        },
        callbacks: {
          label: function (context: any) {
            return `매출: ${context.parsed.y?.toLocaleString() || '0'}원`;
          },
        },
      },
    },
    scales: {
      y: {
        beginAtZero: true,
        grid: {
          color: "#f0f1f3",
          drawBorder: false,
        },
        ticks: {
          color: "#666d78",
          font: {
            size: 12,
            weight: "normal" as const,
          },
          callback: function (value: any) {
            return value.toLocaleString() + "원";
          },
        },
      },
      x: {
        grid: {
          display: false,
        },
        ticks: {
          color: "#666d78",
          font: {
            size: 12,
            weight: "normal" as const,
          },
          maxRotation: 45,
          minRotation: 0,
        },
      },
    },
  };

  useEffect(() => {
    // 초기 슬라이더 위치 설정
    updateSliderPosition(0);
    
    // 클라이언트에서만 현재 날짜로 초기화
    if (typeof window !== "undefined") {
      const now = new Date();
      const currentYear = now.getFullYear();
      
      // 년도 옵션 생성
      const years = Array.from({ length: 5 }, (_, i) => currentYear - i);
      setYearOptions(years);
      
      setIndividualFilters(prev => ({
        ...prev,
        year: currentYear.toString(),
        month: (now.getMonth() + 1).toString(),
      }));
      setBranchFilters(prev => ({
        ...prev,
        year: currentYear.toString(),
        month: (now.getMonth() + 1).toString(),
      }));
      setLastUpdateTime(now);
    }
  }, []);

  useEffect(() => {
    // isLoading이 false가 될 때까지 기다림
    if (isLoading) {
      return;
    }

    if (!user) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  // 서버에 애니메이션 상태 저장
  // 애니메이션 상태 초기화 함수
  const clearAllAnimations = useCallback(() => {
    setAnimatingItems({});
    setRankChanges({});
    setPriceChanges({});
    setBackgroundPulse(null);
  }, []);

  const saveAnimationToServer = useCallback(
    async (
      managerName: string,
      type: "rank_change" | "price_change",
      direction: "up" | "down" | "new" | "same"
    ) => {
      try {
        const expiresAt = new Date(Date.now() + 300000); // 5분 후

        // 해당 담당자의 기존 애니메이션만 삭제
        await supabase
          .from("ranking_animations")
          .delete()
          .eq("manager_name", managerName);

        // 새 애니메이션 저장
        const { error } = await supabase.from("ranking_animations").insert({
          manager_name: managerName,
          animation_type: type,
          change_direction: direction,
          expires_at: expiresAt.toISOString(),
        });

        if (error) {
          logger.error("애니메이션 상태 저장 오류:", error);
          logger.error("오류 상세:", JSON.stringify(error, null, 2));
        } else {
          // 저장 성공 시 즉시 클라이언트 상태 업데이트
          logger.log("애니메이션 저장 성공:", {
            managerName,
            type,
            direction,
          });

          // 기존 상태를 유지하면서 새로운 상태 추가
          setAnimatingItems((prev) => ({
            ...prev,
            [managerName]: direction as "up" | "down" | "new",
          }));
          setRankChanges((prev) => ({
            ...prev,
            [managerName]: direction as "up" | "down" | "new" | "same",
          }));

          // 가격 변동도 함께 설정 (순위 변동 시에도 거래대금 색상 표시)
          if (type === "price_change" || type === "rank_change") {
            setPriceChanges((prev) => ({
              ...prev,
              [managerName]: direction as "up" | "down" | "same",
            }));
            logger.log("가격 변동 설정:", { managerName, direction, type });
          }

          // 배경 펄스 효과 설정
          if (direction === "new") {
            setBackgroundPulse("new");
          } else if (direction === "up") {
            setBackgroundPulse("up");
          } else if (direction === "down") {
            setBackgroundPulse("down");
          }
        }
      } catch (error) {
        logger.error("애니메이션 상태 저장 중 오류:", error);
      }
    },
    []
  );

  // 서버에서 애니메이션 상태 가져오기
  const fetchServerAnimations = useCallback(async () => {
    try {
      // 만료된 애니메이션 먼저 삭제
      await supabase
        .from("ranking_animations")
        .delete()
        .lt("expires_at", new Date().toISOString());

      // 유효한 애니메이션만 가져오기
      const { data, error } = await supabase
        .from("ranking_animations")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        logger.error("서버 애니메이션 상태 가져오기 오류:", error);
        return;
      }

      const animations: {
        [key: string]: {
          type: "rank_change" | "price_change";
          direction: "up" | "down" | "new" | "same";
          expiresAt: string;
        };
      } = {};

      data?.forEach((item) => {
        animations[item.manager_name] = {
          type: item.animation_type,
          direction: item.change_direction,
          expiresAt: item.expires_at,
        };
      });

      setServerAnimations(animations);
    } catch (error) {
      logger.error("서버 애니메이션 상태 가져오기 중 오류:", error);
    }
  }, []);

  // 애니메이션 타이머 관리 함수 (서버 기반으로 변경)
  const resetAnimationTimer = useCallback(() => {
    // 클라이언트 측 타이머는 제거하고 서버 애니메이션만 사용
    // 서버에서 만료 시간을 관리하므로 클라이언트 타이머 불필요
  }, []);

  // 순위 변동 감지 함수
  const detectRankChanges = (newData: RankingData[]) => {
    const changes: { [key: string]: "up" | "down" | "same" | "new" } = {};
    const animations: { [key: string]: "up" | "down" | "new" | null } = {};
    let hasUpChange = false;
    let hasDownChange = false;
    let hasNewEntry = false;

    logger.log("순위 변동 감지 시작:", {
      newDataLength: newData.length,
      previousDataLength: previousDataRef.current.length,
      timestamp: new Date().toISOString(),
    });

    newData.forEach((newItem) => {
      const oldItem = previousDataRef.current.find(
        (item) => item.manager === newItem.manager
      );

      if (!oldItem) {
        changes[newItem.manager] = "new";
        animations[newItem.manager] = "new";
        hasNewEntry = true;
        logger.log("새로운 담당자 감지:", newItem.manager);
      } else if (newItem.rank < oldItem.rank) {
        changes[newItem.manager] = "up";
        animations[newItem.manager] = "up";
        hasUpChange = true;
        logger.log("순위 상승 감지:", {
          manager: newItem.manager,
          oldRank: oldItem.rank,
          newRank: newItem.rank,
          change: oldItem.rank - newItem.rank,
        });
      } else if (newItem.rank > oldItem.rank) {
        changes[newItem.manager] = "down";
        animations[newItem.manager] = "down";
        hasDownChange = true;
        logger.log("순위 하락 감지:", {
          manager: newItem.manager,
          oldRank: oldItem.rank,
          newRank: newItem.rank,
          change: newItem.rank - oldItem.rank,
        });
      } else {
        changes[newItem.manager] = "same";
        animations[newItem.manager] = null;
      }
    });

    // 순위 변동이 있으면 서버에 저장하고 15분 동안 유지
    if (hasUpChange || hasDownChange || hasNewEntry) {
      // 실제로 순위가 변동된 담당자만 서버에 저장
      const changedManagers = Object.entries(changes).filter(
        ([_, change]) => change !== "same"
      );

      logger.log("순위 변동된 담당자들:", changedManagers);

      // 가장 큰 순위 변동이 있는 담당자만 애니메이션 적용
      if (changedManagers.length > 0) {
        // 모든 순위 변동된 담당자에게 애니메이션 적용
        changedManagers.forEach(([managerName, direction]) => {
          logger.log("서버에 애니메이션 저장:", {
            managerName,
            direction,
            type: "rank_change",
          });
          saveAnimationToServer(managerName, "rank_change", direction);
        });
      }

      resetAnimationTimer();
    } else {
      logger.log("순위 변동 없음");
    }
  };

  // 가격 변동 감지 함수
  const detectPriceChanges = (newData: RankingData[]) => {
    const changes: { [key: string]: "up" | "down" | "same" } = {};
    const animations: { [key: string]: "up" | "down" | "new" | null } = {};
    let hasPriceChange = false;

    logger.log("가격 변동 감지 시작:", {
      newDataLength: newData.length,
      previousDataLength: previousDataRef.current.length,
      timestamp: new Date().toISOString(),
    });

    // 디버깅: 이전 데이터와 현재 데이터의 첫 번째 항목 비교
    if (newData.length > 0 && previousDataRef.current.length > 0) {
      const firstNew = newData[0];
      const firstOld = previousDataRef.current[0];
      logger.log("첫 번째 항목 비교:", {
        manager: firstNew.manager,
        newAmount: firstNew.totalPaymentAmount,
        oldAmount: firstOld.totalPaymentAmount,
        difference: firstNew.totalPaymentAmount - firstOld.totalPaymentAmount,
      });
    }

    newData.forEach((newItem) => {
      const oldItem = previousDataRef.current.find(
        (item) => item.manager === newItem.manager
      );

      if (oldItem) {
        logger.log("담당자별 가격 비교:", {
          manager: newItem.manager,
          oldAmount: oldItem.totalPaymentAmount,
          newAmount: newItem.totalPaymentAmount,
          difference: newItem.totalPaymentAmount - oldItem.totalPaymentAmount,
          isEqual: newItem.totalPaymentAmount === oldItem.totalPaymentAmount,
        });

        if (newItem.totalPaymentAmount > oldItem.totalPaymentAmount) {
          changes[newItem.manager] = "up";
          animations[newItem.manager] = "up";
          hasPriceChange = true;
          logger.log("가격 상승 감지:", {
            manager: newItem.manager,
            oldAmount: oldItem.totalPaymentAmount,
            newAmount: newItem.totalPaymentAmount,
            change: newItem.totalPaymentAmount - oldItem.totalPaymentAmount,
          });
        } else if (newItem.totalPaymentAmount < oldItem.totalPaymentAmount) {
          changes[newItem.manager] = "down";
          animations[newItem.manager] = "down";
          hasPriceChange = true;
          logger.log("가격 하락 감지:", {
            manager: newItem.manager,
            oldAmount: oldItem.totalPaymentAmount,
            newAmount: newItem.totalPaymentAmount,
            change: oldItem.totalPaymentAmount - newItem.totalPaymentAmount,
          });
        } else {
          changes[newItem.manager] = "same";
          animations[newItem.manager] = null;
        }
      } else {
        logger.log("새로운 담당자 (가격 비교 불가):", newItem.manager);
      }
    });

    // 클라이언트 상태는 서버 저장 후 자동으로 업데이트됨
    // setPriceChanges(changes);
    // setAnimatingItems(animations);

    // 가격 변동이 있으면 서버에 저장하고 15분 동안 유지
    if (hasPriceChange) {
      // 실제로 가격이 변동된 담당자만 서버에 저장
      const changedManagers = Object.entries(changes).filter(
        ([_, change]) => change !== "same"
      );

      logger.log("가격 변동된 담당자들:", changedManagers);

      // 가장 큰 가격 변동이 있는 담당자만 애니메이션 적용
      if (changedManagers.length > 0) {
        // 모든 가격 변동된 담당자에게 애니메이션 적용
        changedManagers.forEach(([managerName, direction]) => {
          logger.log("서버에 애니메이션 저장:", {
            managerName,
            direction,
            type: "price_change",
          });
          saveAnimationToServer(managerName, "price_change", direction);
        });
      }

      resetAnimationTimer();
    } else {
      logger.log("가격 변동 없음");
    }
  };

  // 월별 랭킹 스냅샷 저장 함수
  const saveRankingSnapshot = async (
    year: number,
    month: number,
    individualData: RankingData[],
    branchData: BranchRankingData[]
  ) => {
    try {
      // 개인 랭킹 스냅샷 저장 (upsert 사용)
      const individualSnapshots = individualData.map((item) => ({
        year,
        month,
        manager_name: item.manager,
        branch: item.branch,
        team: item.team,
        rank_position: item.rank,
        total_payment_amount: item.totalPaymentAmount,
        total_commission: item.totalCommission,
        customer_count: item.customerCount,
        manager_avatar: item.managerAvatar || null,
      }));

      // upsert: 있으면 업데이트, 없으면 삽입
      const { error: individualError } = await supabase
        .from("monthly_ranking_snapshots")
        .upsert(individualSnapshots, {
          onConflict: "year,month,manager_name",
          ignoreDuplicates: false,
        });

      if (individualError) {
        logger.error("개인 랭킹 스냅샷 저장 오류:", individualError);
      } else {
        logger.log(
          `${year}년 ${month}월 개인 랭킹 스냅샷 저장 완료:`,
          individualSnapshots.length,
          "개"
        );
      }

      // 지점 랭킹 스냅샷 저장 (upsert 사용)
      const branchSnapshots = branchData.map((item) => ({
        year,
        month,
        branch: item.branch,
        rank_position: item.rank,
        total_payment_amount: item.totalPaymentAmount,
        total_commission: item.totalCommission,
        customer_count: item.customerCount,
      }));

      // upsert: 있으면 업데이트, 없으면 삽입
      const { error: branchError } = await supabase
        .from("monthly_branch_ranking_snapshots")
        .upsert(branchSnapshots, {
          onConflict: "year,month,branch",
          ignoreDuplicates: false,
        });

      if (branchError) {
        logger.error("지점 랭킹 스냅샷 저장 오류:", branchError);
      } else {
        logger.log(
          `${year}년 ${month}월 지점 랭킹 스냅샷 저장 완료:`,
          branchSnapshots.length,
          "개"
        );
      }
    } catch (error) {
      logger.error("랭킹 스냅샷 저장 중 오류:", error);
    }
  };

  // 스냅샷에서 랭킹 데이터 가져오기
  const fetchRankingFromSnapshot = async (year: number, month: number) => {
    try {
      // 개인 랭킹 스냅샷 조회
      const { data: individualData, error: individualError } = await supabase
        .from("monthly_ranking_snapshots")
        .select("*")
        .eq("year", year)
        .eq("month", month)
        .order("rank_position", { ascending: true });

      if (individualError) {
        logger.error("개인 랭킹 스냅샷 조회 오류:", individualError);
        return null;
      }

      // 지점 랭킹 스냅샷 조회
      const { data: branchData, error: branchError } = await supabase
        .from("monthly_branch_ranking_snapshots")
        .select("*")
        .eq("year", year)
        .eq("month", month)
        .order("rank_position", { ascending: true });

      if (branchError) {
        logger.error("지점 랭킹 스냅샷 조회 오류:", branchError);
        return null;
      }

      if (!individualData || individualData.length === 0) {
        return null; // 스냅샷이 없으면 null 반환
      }

      // 스냅샷 데이터를 RankingData 형식으로 변환
      const sortedIndividualData: RankingData[] = individualData.map(
        (item) => ({
          rank: item.rank_position,
          branch: item.branch,
          team: item.team,
          manager: item.manager_name,
          managerAvatar: item.manager_avatar,
          totalPaymentAmount: item.total_payment_amount,
          totalCommission: item.total_commission,
          customerCount: item.customer_count,
        })
      );

      const sortedBranchData: BranchRankingData[] =
        branchData?.map((item) => ({
          rank: item.rank_position,
          branch: item.branch,
          totalPaymentAmount: item.total_payment_amount,
          totalCommission: item.total_commission,
          customerCount: item.customer_count,
        })) || [];

      return { sortedIndividualData, sortedBranchData };
    } catch (error) {
      logger.error("스냅샷 조회 중 오류:", error);
      return null;
    }
  };

  // 월별 실적 데이터 가져오기 (2025년 9월부터 현재까지)
  const fetchMonthlyData = async (managerName: string) => {
    try {
      const currentDate = new Date();
      const currentYear = currentDate.getFullYear();
      const currentMonth = currentDate.getMonth() + 1;

      const monthlyResults: { month: string; amount: number }[] = [];

      logger.log(`${managerName} 월별 데이터 조회 시작 (2025년 9월~현재)`);

      // 2025년 9월부터 현재까지 순회
      const startYear = 2025;
      const startMonth = 9;

      for (let year = startYear; year <= currentYear; year++) {
        const firstMonth = year === startYear ? startMonth : 1;
        const lastMonth = year === currentYear ? currentMonth : 12;

        for (let month = firstMonth; month <= lastMonth; month++) {
          let totalAmount = 0;

          // 먼저 스냅샷에서 데이터 조회
          const { data: snapshotData, error: snapshotError } = await supabase
            .from("monthly_ranking_snapshots")
            .select("total_payment_amount")
            .eq("year", year)
            .eq("month", month)
            .eq("manager_name", managerName)
            .single();

          if (!snapshotError && snapshotData) {
            // 스냅샷 데이터가 있으면 사용
            totalAmount = snapshotData.total_payment_amount;
            logger.log(
              `${year}년 ${month}월 스냅샷에서 데이터 조회: ${totalAmount.toLocaleString()}원`
            );
          } else {
            // 스냅샷 데이터가 없으면 customers 테이블에서 계산
            const startDate = new Date(year, month - 1, 1);
            const endDate = new Date(year, month, 0);
            endDate.setHours(23, 59, 59, 999);

            logger.log(
              `${year}년 ${month}월 customers에서 조회 (스냅샷 없음):`,
              {
                start: startDate.toISOString(),
                end: endDate.toISOString(),
              }
            );

            const { data, error } = await supabase
              .from("customers")
              .select("payment_amount")
              .eq("manager", managerName)
              .gte("created_at", startDate.toISOString())
              .lte("created_at", endDate.toISOString());

            if (!error && data) {
              totalAmount = data.reduce(
                (sum, item) => sum + (item.payment_amount || 0),
                0
              );
              logger.log(
                `${year}년 ${month}월 customers 계산 결과: ${totalAmount.toLocaleString()}원`
              );
            }
          }

          // 2025년과 2026년을 구분하여 레이블 생성
          const monthLabel =
            year === 2025
              ? `'25 ${month}월`
              : year === 2026
              ? `'26 ${month}월`
              : `${month}월`;

          monthlyResults.push({
            month: monthLabel,
            amount: totalAmount,
          });
        }
      }

      logger.log("월별 데이터 최종 결과:", monthlyResults);
      setMonthlyData(monthlyResults);
    } catch (error) {
      logger.error("월별 데이터 조회 오류:", error);
    }
  };

  // CRM 데이터에서 순위 계산
  const fetchRankingData = async () => {
    setIsUpdating(true);
    try {
      // 년도와 월 필터 적용 (빈 문자열일 경우 현재 날짜 사용)
      const year = parseInt(individualFilters.year) || new Date().getFullYear();
      const month = parseInt(individualFilters.month) || (new Date().getMonth() + 1);

      // 현재 년월 확인
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      const isCurrentMonth = year === currentYear && month === currentMonth;

      logger.log("필터링 조건:", {
        year,
        month,
        isCurrentMonth,
        currentYear,
        currentMonth,
      });

      // 과거 월이면 스냅샷 먼저 확인
      if (!isCurrentMonth) {
        logger.log("과거 월 데이터 조회: 스냅샷 확인 중...");

        // 과거 월은 애니메이션 상태 초기화
        setAnimatingItems({});
        setRankChanges({});
        setPriceChanges({});
        setBackgroundPulse(null);

        const snapshotData = await fetchRankingFromSnapshot(year, month);

        if (snapshotData) {
          logger.log(
            "스냅샷에서 데이터 로드:",
            snapshotData.sortedIndividualData.length,
            "개"
          );
          setIndividualRankingData(snapshotData.sortedIndividualData);
          setBranchRankingData(snapshotData.sortedBranchData);
          setIsUpdating(false);
          return;
        }

        logger.log("스냅샷 없음: customers 테이블에서 계산하여 스냅샷 생성");
      }

      // 현재 월이거나 스냅샷이 없으면 실시간 계산
      // 해당 년월의 시작일과 종료일 계산
      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0, 23, 59, 59);

      logger.log("실시간 계산:", {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      });

      const { data, error } = await supabase
        .from("customers")
        .select("*")
        .gte("created_at", startDate.toISOString())
        .lte("created_at", endDate.toISOString())
        .order("created_at", { ascending: false });

      if (error) {
        logger.error("순위 데이터 가져오기 오류:", error);
        return;
      }

      logger.log("필터링된 데이터 개수:", data?.length || 0);

      // 담당자별로 데이터 그룹화
      const managerStats = new Map<
        string,
        {
          branch: string;
          team: string;
          manager: string;
          managerAvatar?: string;
          totalPaymentAmount: number;
          totalCommission: number;
          customerCount: number;
        }
      >();

      // 지점별로 데이터 그룹화
      const branchStats = new Map<
        string,
        {
          totalPaymentAmount: number;
          totalCommission: number;
          customerCount: number;
        }
      >();

      data?.forEach((item) => {
        // 담당자별 통계
        const managerKey = item.manager;
        if (!managerStats.has(managerKey)) {
          managerStats.set(managerKey, {
            branch: item.branch,
            team: item.team,
            manager: item.manager,
            totalPaymentAmount: 0,
            totalCommission: 0,
            customerCount: 0,
          });
        }
        const managerStat = managerStats.get(managerKey)!;
        managerStat.totalPaymentAmount += item.payment_amount || 0;
        managerStat.totalCommission += item.commission || 0;
        managerStat.customerCount += 1;

        // 지점별 통계
        const branchKey = item.branch;
        if (!branchStats.has(branchKey)) {
          branchStats.set(branchKey, {
            totalPaymentAmount: 0,
            totalCommission: 0,
            customerCount: 0,
          });
        }
        const branchStat = branchStats.get(branchKey)!;
        branchStat.totalPaymentAmount += item.payment_amount || 0;
        branchStat.totalCommission += item.commission || 0;
        branchStat.customerCount += 1;
      });

      // 사용자 아바타 정보 가져오기
      const { data: usersData, error: usersError } = await supabase
        .from("users")
        .select("id, name")
        .in("name", Array.from(managerStats.keys()));

      if (usersError) {
        logger.error("사용자 정보 가져오기 오류:", usersError);
      }

      // 사용자 ID 목록 추출
      const userIds = usersData?.map((user) => user.id) || [];

      // user_profiles 테이블에서 아바타 정보 가져오기
      const { data: profilesData, error: profilesError } = await supabase
        .from("user_profiles")
        .select("user_id, avatar")
        .in("user_id", userIds);

      if (profilesError) {
        logger.error("사용자 아바타 정보 가져오기 오류:", profilesError);
      }

      // 아바타 정보를 담당자별로 매핑
      const avatarMap = new Map<string, string>();
      usersData?.forEach((user) => {
        const profile = profilesData?.find((p) => p.user_id === user.id);
        if (user.name && profile?.avatar) {
          avatarMap.set(user.name, profile.avatar);
        }
      });

      // 담당자별 순위 (총 결제금액 기준)
      const sortedIndividualData = Array.from(managerStats.values())
        .sort((a, b) => b.totalPaymentAmount - a.totalPaymentAmount)
        .map((item, index) => {
          const newRank = index + 1;
          const oldItem = previousDataRef.current.find(
            (prev) => prev.manager === item.manager
          );

          return {
            rank: newRank,
            ...item,
            managerAvatar: avatarMap.get(item.manager),
            previousRank: oldItem?.rank,
            rankChange: oldItem ? oldItem.rank - newRank : 0,
            amountChange: oldItem
              ? item.totalPaymentAmount - oldItem.totalPaymentAmount
              : 0,
          };
        });

      // 지점별 순위 (총 결제금액 기준)
      const sortedBranchData = Array.from(branchStats.entries())
        .map(([branch, stats]) => ({
          rank: 0, // 임시
          branch,
          ...stats,
        }))
        .sort((a, b) => b.totalPaymentAmount - a.totalPaymentAmount)
        .map((item, index) => ({
          ...item,
          rank: index + 1,
        }));

      // 현재 월일 때만 순위 변동 감지 및 애니메이션 적용
      if (isCurrentMonth && previousDataRef.current.length > 0) {
        detectRankChanges(sortedIndividualData);
        detectPriceChanges(sortedIndividualData);
      } else if (!isCurrentMonth) {
        // 과거 월은 애니메이션 초기화
        setAnimatingItems({});
        setRankChanges({});
        setPriceChanges({});
        setBackgroundPulse(null);
      }

      // 이전 데이터를 현재 데이터로 업데이트 (다음 비교를 위해)
      previousDataRef.current = [...sortedIndividualData];
      setPreviousData(sortedIndividualData);

      // 로컬 스토리지에도 저장 (페이지 새로고침 시에도 유지)
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(
            "ranking_previous_data",
            JSON.stringify(sortedIndividualData)
          );
          logger.log(
            "로컬 스토리지에 이전 데이터 저장:",
            sortedIndividualData.length,
            "개"
          );
        } catch (error) {
          logger.error("로컬 스토리지 저장 오류:", error);
        }
      }

      // 현재 월이든 과거 월이든 항상 스냅샷 저장 (덮어쓰기)
      logger.log(`${year}년 ${month}월 랭킹 스냅샷 저장 중...`);
      await saveRankingSnapshot(
        year,
        month,
        sortedIndividualData,
        sortedBranchData
      );

      // 데이터가 실제로 변경되었는지 확인 (순위나 금액 변화)
      const hasDataChanged =
        previousData.length > 0 &&
        (sortedIndividualData.length !== previousData.length ||
          sortedIndividualData.some((newItem, index) => {
            const oldItem = previousData[index];
            return (
              !oldItem ||
              newItem.rank !== oldItem.rank ||
              newItem.totalPaymentAmount !== oldItem.totalPaymentAmount
            );
          }));

      setIndividualRankingData(sortedIndividualData);
      setBranchRankingData(sortedBranchData);

      // 데이터가 실제로 변경되었을 때만 시간 업데이트
      if (hasDataChanged || previousData.length === 0) {
        const now = new Date();
        setLastUpdateTime(now);

        // 각 담당자별 마지막 업데이트 시간 기록 (매출 변화 감지 시점)
        const newManagerUpdates: { [key: string]: Date } = {};
        sortedIndividualData.forEach((item, index) => {
          // 각 담당자별로 다른 시간 생성 (인덱스 기반으로 분산)
          const minutesAgo = index * 3; // 0분, 3분, 6분, 9분, 12분 전
          const itemTime = new Date(now.getTime() - minutesAgo * 60 * 1000);
          newManagerUpdates[item.manager] = itemTime;
        });
        setManagerLastUpdate(newManagerUpdates);
      }
    } catch (error) {
      logger.error("순위 데이터 가져오기 오류:", error);
    } finally {
      setIsUpdating(false);
    }
  };

  useEffect(() => {
    if (user) {
      // 현재 월 확인
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      const selectedYear = parseInt(individualFilters.year);
      const selectedMonth = parseInt(individualFilters.month);
      const isCurrentMonth =
        selectedYear === currentYear && selectedMonth === currentMonth;

      // 현재 월일 때만 서버 애니메이션 상태를 로드
      if (isCurrentMonth) {
        fetchServerAnimations().then(() => {
          // 서버 애니메이션 로드 후 약간의 지연을 두고 다시 한 번 로드
          setTimeout(() => {
            fetchServerAnimations();
          }, 500);
        });
      }

      fetchRankingData();

      // Supabase Realtime 연결 설정
      const channel = supabase
        .channel("ranking-updates")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "customers",
          },
          (payload) => {
            // 데이터 변경 시 랭킹 데이터 다시 가져오기
            fetchRankingData();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "ranking_animations",
          },
          (payload) => {
            // 현재 월일 때만 서버 애니메이션 상태 다시 로드
            const now = new Date();
            const currentYear = now.getFullYear();
            const currentMonth = now.getMonth() + 1;
            const selectedYear = parseInt(individualFilters.year);
            const selectedMonth = parseInt(individualFilters.month);
            const isCurrentMonth =
              selectedYear === currentYear && selectedMonth === currentMonth;

            if (isCurrentMonth) {
              fetchServerAnimations();
            }
          }
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            setRealtimeConnected(true);
            setConnectionStable(true);
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            setRealtimeConnected(false);
            setConnectionStable(false);
          }
        });

      // 컴포넌트 언마운트 시 정리
      return () => {
        supabase.removeChannel(channel);
        if (connectionDebounceTimer) {
          clearTimeout(connectionDebounceTimer);
        }
        if (animationTimerRef.current) {
          clearTimeout(animationTimerRef.current);
        }
      };
    }
  }, [
    user,
    fetchServerAnimations,
    saveAnimationToServer,
    resetAnimationTimer,
    individualFilters.year,
    individualFilters.month,
  ]);

  // 필터 변경 시 데이터 다시 가져오기
  useEffect(() => {
    if (user) {
      fetchRankingData();
    }
  }, [individualFilters.year, individualFilters.month, user]);

  // 필터 변경 시 페이지를 1로 초기화
  useEffect(() => {
    setCurrentPage(1);
  }, [
    individualFilters.year,
    individualFilters.month,
    individualFilters.branch,
    individualFilters.team,
    individualFilters.searchName,
  ]);

  // 서버 애니메이션 상태를 클라이언트 상태와 동기화
  useEffect(() => {
    // 현재 월 확인
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    const selectedYear = parseInt(individualFilters.year);
    const selectedMonth = parseInt(individualFilters.month);
    const isCurrentMonth =
      selectedYear === currentYear && selectedMonth === currentMonth;

    // 과거 월이면 애니메이션 적용 안함
    if (!isCurrentMonth) {
      setAnimatingItems({});
      setRankChanges({});
      setPriceChanges({});
      setBackgroundPulse(null);
      return;
    }

    const currentTime = new Date();
    const validAnimations: { [key: string]: "up" | "down" | "new" | null } = {};
    const validChanges: { [key: string]: "up" | "down" | "new" | "same" } = {};
    const validPriceChanges: { [key: string]: "up" | "down" | "same" } = {};
    let hasValidAnimations = false;

    Object.entries(serverAnimations).forEach(([manager, animation]) => {
      const expiresAt = new Date(animation.expiresAt);

      if (expiresAt > currentTime) {
        // 아직 유효한 애니메이션
        validAnimations[manager] = animation.direction as "up" | "down" | "new";
        validChanges[manager] = animation.direction as
          | "up"
          | "down"
          | "new"
          | "same";

        // 가격 변동도 함께 설정 (순위 변동 시에도 거래대금 색상 표시)
        if (
          animation.type === "price_change" ||
          animation.type === "rank_change"
        ) {
          validPriceChanges[manager] = animation.direction as
            | "up"
            | "down"
            | "same";
        }

        hasValidAnimations = true;
      }
      // 만료된 애니메이션은 자동으로 제외됨
    });

    setAnimatingItems(validAnimations);
    setRankChanges(validChanges);
    setPriceChanges(validPriceChanges);

    // 유효한 애니메이션이 있으면 배경 펄스 효과
    if (hasValidAnimations) {
      const hasNew = Object.values(validAnimations).some(
        (dir) => dir === "new"
      );
      const hasUp = Object.values(validAnimations).some((dir) => dir === "up");
      const hasDown = Object.values(validAnimations).some(
        (dir) => dir === "down"
      );

      if (hasNew) {
        setBackgroundPulse("new");
      } else if (hasUp) {
        setBackgroundPulse("up");
      } else if (hasDown) {
        setBackgroundPulse("down");
      }
    } else {
      setBackgroundPulse(null);
    }
  }, [serverAnimations, individualFilters.year, individualFilters.month]);

  // 페이지 포커스 시 애니메이션 상태 새로고침 (사용자 로그인 시에만)
  useEffect(() => {
    if (!user) return;

    const handleFocus = () => {
      logger.log("페이지 포커스 감지 - 데이터 새로고침 시작");

      // 현재 월 확인
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      const selectedYear = parseInt(individualFilters.year);
      const selectedMonth = parseInt(individualFilters.month);
      const isCurrentMonth =
        selectedYear === currentYear && selectedMonth === currentMonth;

      // 페이지 포커스 시 데이터와 애니메이션 상태 모두 새로고침
      fetchRankingData(); // 랭킹 데이터 새로고침

      // 현재 월일 때만 애니메이션 새로고침
      if (isCurrentMonth) {
        setTimeout(() => {
          fetchServerAnimations();
        }, 100);
        setTimeout(() => {
          fetchServerAnimations();
        }, 500);
        setTimeout(() => {
          fetchServerAnimations();
        }, 1000);
      }
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        logger.log("페이지 가시성 변경 감지 - 데이터 새로고침 시작");

        // 현재 월 확인
        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonth = now.getMonth() + 1;
        const selectedYear = parseInt(individualFilters.year);
        const selectedMonth = parseInt(individualFilters.month);
        const isCurrentMonth =
          selectedYear === currentYear && selectedMonth === currentMonth;

        // 페이지 가시성 변경 시 데이터와 애니메이션 상태 모두 새로고침
        fetchRankingData(); // 랭킹 데이터 새로고침

        // 현재 월일 때만 애니메이션 새로고침
        if (isCurrentMonth) {
          setTimeout(() => {
            fetchServerAnimations();
          }, 100);
          setTimeout(() => {
            fetchServerAnimations();
          }, 500);
          setTimeout(() => {
            fetchServerAnimations();
          }, 1000);
        }
      }
    };

    // 페이지 로드 완료 후에도 한 번 더 체크
    const handleLoad = () => {
      logger.log("페이지 로드 완료 - 데이터 새로고침 시작");

      // 현재 월 확인
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      const selectedYear = parseInt(individualFilters.year);
      const selectedMonth = parseInt(individualFilters.month);
      const isCurrentMonth =
        selectedYear === currentYear && selectedMonth === currentMonth;

      // 현재 월일 때만 애니메이션 새로고침
      if (isCurrentMonth) {
        setTimeout(() => {
          fetchServerAnimations();
        }, 300);
        setTimeout(() => {
          fetchServerAnimations();
        }, 800);
      }

      setTimeout(() => {
        fetchRankingData(); // 랭킹 데이터도 새로고침
      }, 1200);
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("load", handleLoad);

    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("load", handleLoad);
    };
  }, [
    user,
    fetchServerAnimations,
    clearAllAnimations,
    individualFilters.year,
    individualFilters.month,
  ]);

  // 주기적으로 서버 애니메이션 상태 체크 (30초마다, 사용자 로그인 시에만, 현재 월만)
  useEffect(() => {
    if (!user) return;

    // 현재 월 확인
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    const selectedYear = parseInt(individualFilters.year);
    const selectedMonth = parseInt(individualFilters.month);
    const isCurrentMonth =
      selectedYear === currentYear && selectedMonth === currentMonth;

    // 과거 월이면 체크 안함
    if (!isCurrentMonth) return;

    const interval = setInterval(() => {
      logger.log("주기적 애니메이션 상태 체크");
      fetchServerAnimations();
    }, 30000); // 30초마다

    return () => clearInterval(interval);
  }, [
    user,
    fetchServerAnimations,
    individualFilters.year,
    individualFilters.month,
  ]);

  // 필터링된 데이터 계산
  const filteredIndividualData = individualRankingData.filter((item) => {
    // 지점 필터
    if (
      individualFilters.branch !== "전체 지점" &&
      item.branch !== individualFilters.branch
    )
      return false;

    // 팀 필터
    if (
      individualFilters.team !== "전체" &&
      item.team !== individualFilters.team
    )
      return false;

    // 이름 검색 필터
    if (
      individualFilters.searchName &&
      !item.manager.includes(individualFilters.searchName)
    )
      return false;

    return true;
  });

  // 페이지네이션 계산
  const totalPages = Math.ceil(filteredIndividualData.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentIndividualData = filteredIndividualData.slice(
    startIndex,
    endIndex
  );

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    // 페이지 변경 시 상단으로 스크롤
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const filteredBranchData = branchRankingData.filter((item) => {
    // 지점 필터
    if (
      branchFilters.branch !== "전체 지점" &&
      item.branch !== branchFilters.branch
    )
      return false;

    // 이름 검색 필터
    if (
      branchFilters.searchName &&
      !item.branch.includes(branchFilters.searchName)
    )
      return false;

    return true;
  });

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

  const getBackgroundClass = () => {
    switch (backgroundPulse) {
      case "up":
        return "min-h-screen bg-gradient-to-br from-green-50 to-white transition-all duration-1000";
      case "down":
        return "min-h-screen bg-gradient-to-br from-red-50 to-white transition-all duration-1000";
      case "new":
        return "min-h-screen bg-gradient-to-br from-blue-50 to-white transition-all duration-1000";
      default:
        return "min-h-screen bg-white transition-all duration-1000";
    }
  };

  return (
    <div className={styles.container}>
      <Header />

      <div className={styles.layout}>
        {/* 왼쪽 지점별 매출 패널 */}
        <div className={styles.leftPanel}>
          <div className={styles.panelHeader}>
            <h2 className={styles.panelTitle}>지점별 매출</h2>
            <p className={styles.panelSubtitle}>
              {individualFilters.year}년 {individualFilters.month}월 기준
            </p>
          </div>
          
          <div className={styles.branchSalesList}>
            {filteredBranchData.slice(0, 10).map((item, index) => (
              <div key={item.branch} className={styles.branchSalesItem}>
                <div className={styles.branchRank}>
                  {item.rank === 1 ? (
                    <img
                      src="/images/goldmedal.png"
                      alt="1등"
                      className={styles.medalIcon}
                    />
                  ) : item.rank === 2 ? (
                    <img
                      src="/images/silvermedal.png"
                      alt="2등"
                      className={styles.medalIcon}
                    />
                  ) : (
                    `#${item.rank}`
                  )}
                </div>
                <div className={styles.branchInfo}>
                  <div className={styles.branchName}>{item.branch}</div>
                  <div className={styles.branchStats}>
                    <span className={styles.branchAmount}>
                      {item.totalPaymentAmount.toLocaleString()}원
                    </span>
                    <span className={styles.branchCustomers}>
                      {item.customerCount}명
                    </span>
                  </div>
                </div>
                <div className={styles.branchProgress}>
                  <div 
                    className={styles.progressBar}
                    style={{ 
                      width: `${Math.min(100, (item.totalPaymentAmount / Math.max(...filteredBranchData.map(b => b.totalPaymentAmount))) * 100)}%` 
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 오른쪽 메인 콘텐츠 */}
        <div className={styles.mainContent}>
          {/* 헤더 */}
          <div className={styles.header}>
            <h1 className={styles.title}>
              랭킹 {individualFilters.month || ""}월 기준
            </h1>
            <p className={styles.subtitle}>
              실시간 순위 변동을 확인하세요
              <br />
              <span className={styles.updateTime}>
                마지막 업데이트:{" "}
                {lastUpdateTime ? lastUpdateTime.toLocaleString("ko-KR", {
                  hour: "2-digit",
                  minute: "2-digit",
                }) : "로딩 중..."}
                <span
                  className={`${styles.connectionStatus} ${
                    realtimeConnected ? styles.online : styles.offline
                  }`}
                >
                  {" "}
                  • {realtimeConnected ? "실시간 연결됨" : "연결 중..."}
                </span>
              </span>
            </p>
          </div>

          {/* 토스 스타일 필터 섹션 */}
          <div className={styles.tossFilterSection}>
            {/* 하단 필터 옵션 */}
            <div className={styles.filterOptions}>
              {/* 년도/월 필터 */}
              <div className={styles.searchInputWrapper}>
                <input
                  type="text"
                  className={styles.tossSearchInput}
                  placeholder="담당자 검색"
                  value={individualFilters.searchName}
                  onChange={(e) =>
                    setIndividualFilters({
                      ...individualFilters,
                      searchName: e.target.value,
                    })
                  }
                />
              </div>
              <div className={styles.dateFilter}>
                <select
                  className={styles.tossSelect}
                  value={individualFilters.year}
                  onChange={(e) =>
                    setIndividualFilters({
                      ...individualFilters,
                      year: e.target.value,
                    })
                  }
                >
                  {yearOptions.map((year) => (
                    <option key={year} value={year.toString()}>
                      {year}년
                    </option>
                  ))}
                </select>
                <select
                  className={styles.tossSelect}
                  value={individualFilters.month}
                  onChange={(e) =>
                    setIndividualFilters({
                      ...individualFilters,
                      month: e.target.value,
                    })
                  }
                >
                  <option value="1">1월</option>
                  <option value="2">2월</option>
                  <option value="3">3월</option>
                  <option value="4">4월</option>
                  <option value="5">5월</option>
                  <option value="6">6월</option>
                  <option value="7">7월</option>
                  <option value="8">8월</option>
                  <option value="9">9월</option>
                  <option value="10">10월</option>
                  <option value="11">11월</option>
                  <option value="12">12월</option>
                </select>
              </div>

              {/* 지점/팀 필터 */}
              <div className={styles.locationFilter}>
                <select
                  className={styles.tossSelect}
                  value={individualFilters.branch}
                  onChange={(e) =>
                    setIndividualFilters({
                      ...individualFilters,
                      branch: e.target.value,
                    })
                  }
                >
                  <option value="전체 지점">전체 지점</option>
                  {Array.from(
                    new Set(individualRankingData.map((item) => item.branch))
                  ).map((branch) => (
                    <option key={branch} value={branch}>
                      {branch}
                    </option>
                  ))}
                </select>
                <select
                  className={styles.tossSelect}
                  value={individualFilters.team}
                  onChange={(e) =>
                    setIndividualFilters({
                      ...individualFilters,
                      team: e.target.value,
                    })
                  }
                >
                  <option value="전체">전체 팀</option>
                  {Array.from(
                    new Set(
                      individualRankingData
                        .filter(
                          (item) =>
                            individualFilters.branch === "전체 지점" ||
                            item.branch === individualFilters.branch
                        )
                        .map((item) => item.team)
                    )
                  ).map((team) => (
                    <option key={team} value={team}>
                      {team}
                    </option>
                  ))}
                </select>
              </div>

              {/* 검색 및 초기화 */}
              <div className={styles.searchFilter}>
                <button
                  className={styles.tossResetButton}
                  onClick={() => {
                    const now = new Date();
                    setIndividualFilters({
                      year: now.getFullYear().toString(),
                      branch: "전체 지점",
                      month: (now.getMonth() + 1).toString(),
                      team: "전체",
                      searchName: "",
                    });
                  }}
                >
                  초기화
                </button>
              </div>
            </div>
          </div>

          {/* 랭킹 리스트 */}
          <div className={styles.rankingList}>
            <div className={styles.rankingHeader}>
              <div className="text-center">순위</div>
              <div>담당자</div>
              <div className={styles.metricValue}>매출</div>
              <div className={styles.metricValue}>수수료</div>
              <div className={styles.metricValue}>고객수</div>
            </div>

            <AnimatePresence mode="popLayout">
              {currentIndividualData.map((item, index) => {
                const rankChange = rankChanges[item.manager];
                const priceChange = priceChanges[item.manager];
                const animatingItem = animatingItems[item.manager];

                // 디버깅 로그
                if (rankChange || priceChange || animatingItem) {
                  logger.log("렌더링 애니메이션 상태:", {
                    manager: item.manager,
                    rankChange,
                    priceChange,
                    animatingItem,
                  });
                }

                return (
                  <motion.div
                    key={item.manager}
                    className={styles.rankingItem}
                    layout
                    initial={{ opacity: 0, y: 20 }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      backgroundColor: index % 2 === 0 ? "#f8f8f8" : "#ffffff",
                      color: "#1f2937",
                    }}
                    exit={{ opacity: 0, y: -20 }}
                    transition={{
                      layout: { duration: 0.5, ease: "easeInOut" },
                      opacity: { duration: 0.3 },
                      y: { duration: 0.3 },
                      backgroundColor: { duration: 0.5 },
                    }}
                    whileHover={{
                      backgroundColor: "#eeeeee",
                      scale: 1.01,
                      transition: { duration: 0.2 },
                    }}
                    onClick={() => {
                      setSelectedManager(item);
                      setIsSidebarOpen(true);
                      fetchMonthlyData(item.manager);
                    }}
                    style={{ cursor: "pointer" }}
                  >
                    <motion.div
                      className={`${styles.rankNumber} ${
                        item.rank === 1
                          ? styles.gold
                          : item.rank === 2
                          ? styles.silver
                          : item.rank === 3
                          ? styles.bronze
                          : ""
                      }`}
                      animate={{
                        scale: animatingItem ? 1.2 : 1,
                        color:
                          animatingItem === "up"
                            ? "#2b7fff"
                            : animatingItem === "down"
                            ? "#ef4444"
                            : animatingItem === "new"
                            ? "#3b82f6"
                            : "#1f2937",
                      }}
                      transition={{ duration: 0.3 }}
                    >
                      {item.rank}
                    </motion.div>

                    <div className={styles.userInfo}>
                      <div className={styles.userDetails}>
                        <div className={styles.userNameContainer}>
                          <motion.div
                            className={styles.userName}
                            animate={{
                              color:
                                animatingItem === "up"
                                  ? "#2b7fff"
                                  : animatingItem === "down"
                                  ? "#ef4444"
                                  : animatingItem === "new"
                                  ? "#3b82f6"
                                  : "#1f2937",
                            }}
                            transition={{ duration: 0.3 }}
                          >
                            {item.manager}
                          </motion.div>

                          {/* 순위 변동 표시 - 이름 옆에 */}
                          {rankChange && (
                            <motion.div
                              className={`${styles.rankChangeIndicator} ${
                                styles.nameIndicator
                              } ${
                                rankChange === "up"
                                  ? styles.rankUp
                                  : rankChange === "down"
                                  ? styles.rankDown
                                  : rankChange === "new"
                                  ? styles.rankNew
                                  : ""
                              }`}
                              animate={{
                                opacity: 1,
                                scale: 1,
                              }}
                              transition={{ duration: 0.3 }}
                            >
                              {rankChange === "up" && "▲"}
                              {rankChange === "down" && "▼"}
                              {rankChange === "new" && "NEW"}
                            </motion.div>
                          )}
                        </div>
                        <div className={styles.userBranch}>
                          {item.branch} • {item.team}
                        </div>
                      </div>
                    </div>

                    <motion.div
                      className={`${styles.metricValue} ${
                        priceChange === "up"
                          ? styles.positive
                          : priceChange === "down"
                          ? styles.negative
                          : ""
                      }`}
                      animate={{
                        color:
                          priceChange === "up"
                            ? "#2b7fff" // 가격 상승: 파란색 (순위 상승과 동일)
                            : priceChange === "down"
                            ? "#ef4444" // 가격 하락: 빨간색 (순위 하락과 동일)
                            : "#1f2937",
                        fontWeight: priceChange ? 700 : 400,
                      }}
                      transition={{ duration: 0.3 }}
                    >
                      {item.totalPaymentAmount.toLocaleString()}원
                    </motion.div>

                    <div className={styles.metricValue}>
                      {item.totalCommission.toLocaleString()}원
                    </div>

                    <div className={styles.metricValue}>
                      {item.customerCount}명
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          {/* 페이지네이션 */}
          {filteredIndividualData.length > 0 && (
            <div className={styles.pagination}>
              <div className={styles.paginationContainer}>
                <button
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                  className={styles.navButton}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    className="line-icon"
                  >
                    <path
                      d="M14.3 17.4c-.2 0-.5-.1-.6-.3l-4.5-4.5c-.4-.4-.4-.9 0-1.3l4.5-4.5c.4-.4.9-.4 1.3 0s.4.9 0 1.3L11 12l3.9 3.9c.4.4.4.9 0 1.3-.2.1-.4.2-.6.2z"
                      fill="#a8b2bc"
                    ></path>
                  </svg>
                </button>

                {/* 페이지 번호 (현재 페이지 기준 10개씩) */}
                {(() => {
                  const startPage = Math.floor((currentPage - 1) / 10) * 10 + 1;
                  const endPage = Math.min(startPage + 9, totalPages);

                  return (
                    <>
                      {startPage > 1 && (
                        <>
                          <button
                            onClick={() => handlePageChange(1)}
                            className={`${styles.pageButton} ${styles.pageButtonInactive}`}
                          >
                            1
                          </button>
                          <span className={styles.ellipsis}>...</span>
                        </>
                      )}
                      {Array.from(
                        { length: endPage - startPage + 1 },
                        (_, i) => startPage + i
                      ).map((page) => (
                        <button
                          key={page}
                          onClick={() => handlePageChange(page)}
                          className={`${styles.pageButton} ${
                            currentPage === page
                              ? styles.pageButtonActive
                              : styles.pageButtonInactive
                          }`}
                        >
                          {page}
                        </button>
                      ))}
                      {endPage < totalPages && (
                        <>
                          <span className={styles.ellipsis}>...</span>
                          <button
                            onClick={() => handlePageChange(totalPages)}
                            className={`${styles.pageButton} ${styles.pageButtonInactive}`}
                          >
                            {totalPages}
                          </button>
                        </>
                      )}
                    </>
                  );
                })()}
                <button
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  className={styles.navButton}
                >
                  <span
                    className="icon p-icon"
                    aria-hidden="false"
                    role="presentation"
                    style={{ height: "24px", width: "24px", minWidth: "24px" }}
                  >
                    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                      <path
                        d="m9.733 17.342c-.23 0-.46-.088-.636-.264-.352-.352-.352-.922 0-1.273l3.896-3.896-3.867-3.867c-.352-.351-.352-.921 0-1.272.352-.352.921-.352 1.272 0l4.504 4.503c.169.168.264.397.264.636s-.096.468-.264.636l-4.534 4.533c-.176.176-.406.264-.636.264z"
                        fill="#b0b8c1"
                      ></path>
                    </svg>
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 슬라이드 사이드바 - 담당자 상세 정보 */}
        <AnimatePresence>
          {isSidebarOpen && selectedManager && (
            <>
              {/* 오버레이 */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3 }}
                className={styles.sidebarOverlay}
                onClick={() => setIsSidebarOpen(false)}
              />

              {/* 사이드바 */}
              <motion.div
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ type: "spring", damping: 30, stiffness: 300 }}
                className={styles.sidebar}
              >
                {/* 헤더 */}
                <div className={styles.sidebarHeader}>
                  <div className={styles.sidebarHeaderInfo}>
                    <div className={styles.sidebarRank}>
                      {selectedManager.rank === 1 ? (
                        <img
                          src="/images/goldmedal.png"
                          alt="1등"
                          className={styles.medalIcon}
                        />
                      ) : selectedManager.rank === 2 ? (
                        <img
                          src="/images/silvermedal.png"
                          alt="2등"
                          className={styles.medalIcon}
                        />
                      ) : selectedManager.rank === 3 ? (
                        <img
                          src="/images/bronzemedal.png"
                          alt="3등"
                          className={styles.medalIcon}
                        />
                      ) : (
                        `#${selectedManager.rank}`
                      )}
                    </div>
                    <div>
                      <h2 className={styles.sidebarTitle}>
                        {selectedManager.manager}
                      </h2>
                      <p className={styles.sidebarSubtitle}>
                        {selectedManager.branch} · {selectedManager.team}
                      </p>
                    </div>
                  </div>
                  <button
                    className={styles.sidebarCloseBtn}
                    onClick={() => setIsSidebarOpen(false)}
                  >
                    ✕
                  </button>
                </div>

                {/* 실적 요약 */}
                <div className={styles.sidebarStatsInline}>
                  <div className={styles.statItem}>
                    <span className={styles.statLabel}>총 매출</span>
                    <span className={styles.statValue}>
                      {selectedManager.totalPaymentAmount.toLocaleString()}원
                    </span>
                  </div>
                  <div className={styles.statItem}>
                    <span className={styles.statLabel}>총 수수료</span>
                    <span className={styles.statValue}>
                      {selectedManager.totalCommission.toLocaleString()}원
                    </span>
                  </div>
                  <div className={styles.statItem}>
                    <span className={styles.statLabel}>고객 수</span>
                    <span className={styles.statValue}>
                      {selectedManager.customerCount}명
                    </span>
                  </div>
                </div>

                {/* 순위 변동 */}
                {selectedManager.rankChange !== undefined &&
                  selectedManager.rankChange !== 0 && (
                    <div className={styles.sidebarRankChange}>
                      <div className={styles.rankChangeLabel}>순위 변동</div>
                      <div
                        className={`${styles.rankChangeValue} ${
                          selectedManager.rankChange > 0
                            ? styles.up
                            : styles.down
                        }`}
                      >
                        {selectedManager.rankChange > 0 ? "▲" : "▼"}{" "}
                        {Math.abs(selectedManager.rankChange)}
                      </div>
                    </div>
                  )}

                {/* 월별 실적 그래프 (2025년 9월부터 실제 데이터) */}
                <div className={styles.sidebarChart}>
                  <h3 className={styles.sidebarSectionTitle}>
                    월별 실적 추이 (2025.09~)
                  </h3>
                  <div className={styles.chartPlaceholder}>
                    {monthlyData.length > 0 ? (
                      <Bar
                        data={{
                          labels: monthlyData.map((item) => item.month),
                          datasets: [
                            {
                              label: "매출",
                              data: monthlyData.map((item) => item.amount),
                              backgroundColor: "#3b82f6",
                              borderRadius: 8,
                            },
                          ],
                        }}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          plugins: {
                            legend: { display: false },
                            tooltip: {
                              callbacks: {
                                label: (context) => {
                                  return `매출: ${context.parsed.y?.toLocaleString() || '0'}원`;
                                },
                              },
                            },
                          },
                          scales: {
                            y: {
                              beginAtZero: true,
                              ticks: {
                                callback: (value) => {
                                  return (
                                    (value as number).toLocaleString() + "원"
                                  );
                                },
                              },
                            },
                          },
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          height: "100%",
                          color: "#8b95a1",
                        }}
                      >
                        데이터 로딩 중...
                      </div>
                    )}
                  </div>
                </div>

                {/* 최근 활동 */}
                <div className={styles.sidebarActivity}>
                  <h3 className={styles.sidebarSectionTitle}>최근 활동</h3>
                  <div className={styles.activityList}>
                    <div className={styles.activityItem}>
                      <div className={styles.activityDot} />
                      <div className={styles.activityContent}>
                        <div className={styles.activityText}>
                          신규 계약 체결
                        </div>
                        <div className={styles.activityTime}>2시간 전</div>
                      </div>
                    </div>
                    <div className={styles.activityItem}>
                      <div className={styles.activityDot} />
                      <div className={styles.activityContent}>
                        <div className={styles.activityText}>순위 상승</div>
                        <div className={styles.activityTime}>5시간 전</div>
                      </div>
                    </div>
                    <div className={styles.activityItem}>
                      <div className={styles.activityDot} />
                      <div className={styles.activityContent}>
                        <div className={styles.activityText}>목표 달성 90%</div>
                        <div className={styles.activityTime}>1일 전</div>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
