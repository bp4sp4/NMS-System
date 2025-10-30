"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState, useLayoutEffect } from "react";
import { supabase } from "@/lib/supabase";
import { Target, DollarSign, TrendingUp, Save, Edit3 } from "lucide-react";

// 상수 정의
const REFRESH_INTERVAL = 5 * 60 * 1000; // 5분
const ACHIEVEMENT_THRESHOLDS = {
  EXCELLENT: 100,
  GOOD: 80,
  FAIR: 60,
} as const;

const ACHIEVEMENT_COLORS = {
  EXCELLENT: "text-green-600 bg-green-100",
  GOOD: "text-blue-600 bg-blue-100",
  FAIR: "text-yellow-600 bg-yellow-100",
  POOR: "text-red-600 bg-red-100",
} as const;

interface KPIData {
  id?: string;
  type: "total" | "branch";
  name: string;
  target_amount: number; // 상반기/하반기 목표
  yearly_target_amount?: number; // 연간 목표
  current_amount: number; // 현재 상반기/하반기 매출
  yearly_current_amount?: number; // 현재 연간 매출
  year: number;
  month?: number;
  period: "first_half" | "second_half"; // 상반기/하반기 구분
  created_at?: string;
  updated_at?: string;
}

export default function AdminKPIPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [kpiData, setKpiData] = useState<KPIData[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedPeriod, setSelectedPeriod] = useState<"first_half" | "second_half">(() => {
    const currentMonth = new Date().getMonth() + 1;
    return currentMonth <= 6 ? "first_half" : "second_half";
  });
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [secondHalfKpiData, setSecondHalfKpiData] = useState<KPIData[]>([]);
  const [isSecondHalfDataLoading, setIsSecondHalfDataLoading] = useState(true);

  // 달성률 계산 유틸리티 함수
  const calculateAchievementRate = (current: number, target: number): number => {
    if (target <= 0) return 0;
    return Math.min((current / target) * 100, 100);
  };

  // 달성률 상태에 따른 색상 반환
  const getAchievementColor = (rate: number): string => {
    if (rate >= ACHIEVEMENT_THRESHOLDS.EXCELLENT) return ACHIEVEMENT_COLORS.EXCELLENT;
    if (rate >= ACHIEVEMENT_THRESHOLDS.GOOD) return ACHIEVEMENT_COLORS.GOOD;
    if (rate >= ACHIEVEMENT_THRESHOLDS.FAIR) return ACHIEVEMENT_COLORS.FAIR;
    return ACHIEVEMENT_COLORS.POOR;
  };

  // 하반기 데이터만 가져오는 함수 (즉시 로드 버전)
  const fetchSecondHalfData = async () => {
    try {
      logger.log("하반기 데이터 로드 시작");
      
      // 하반기 매출 데이터 계산
      const actualSales = await calculateActualSales(selectedYear, "second_half");

      // CRM에서 실제 매출 데이터만 표시 (더미 데이터 제거)
      let finalData: KPIData[] = [];
      
      if (actualSales && actualSales.periodBranchSales && Object.keys(actualSales.periodBranchSales).length > 0) {
        // 실제 매출 데이터가 있는 지점들만 표시
        const branchNames = Object.keys(actualSales.periodBranchSales);
        
        // 실제 지점별 매출 데이터로 하반기 데이터 생성
        finalData = branchNames.map(branchName => ({
          type: "branch",
          name: branchName,
          target_amount: branchName === "AIO지점" ? 500000000 : 
                        branchName === "경영지원본부" ? 400000000 : 300000000, // 지점별 목표값
          current_amount: actualSales.periodBranchSales[branchName] || 0,
          year: selectedYear,
          period: "second_half" as const,
        }));
        
        // 전체 매출 데이터도 추가
        finalData.unshift({
          type: "total",
          name: "전체 매출",
          target_amount: 3000000000,
          current_amount: actualSales.periodTotalSales,
          year: selectedYear,
          period: "second_half" as const,
        });
        
        logger.log("실제 CRM 데이터로 하반기 데이터 생성:", finalData);
      } else {
        logger.log("하반기 매출 데이터가 없습니다.");
        // 매출 데이터가 없으면 빈 배열로 설정
        finalData = [];
      }
      
      // 즉시 상태 업데이트
      setSecondHalfKpiData(finalData);
      logger.log("CRM 기반 하반기 데이터 업데이트 완료:", finalData);
    } catch (error) {
      logger.error("하반기 데이터 로드 오류:", error);
      // 오류 발생 시에도 빈 배열로 설정하여 로딩 상태 해제
      setSecondHalfKpiData([]);
    }
  };

  // 하반기 데이터 즉시 로드 함수 (고정된 년도 사용)
  const loadSecondHalfDataImmediately = async (year: number = 2025) => {
    try {
      logger.log(`하반기 데이터 즉시 로드 시작: ${year}년`);
      setIsSecondHalfDataLoading(true);
      
      // 직접 데이터베이스에서 하반기 매출 조회
      const { data: salesData, error } = await supabase
        .from("customers")
        .select("branch, payment_amount, created_at")
        .eq("customer_type", "계약고객")
        .not("payment_amount", "is", null);

      if (error) {
        logger.error("매출 데이터 조회 오류:", error);
        setSecondHalfKpiData([]);
        setIsSecondHalfDataLoading(false);
        return;
      }

      // 하반기 데이터 필터링 (고정된 년도 사용)
      const secondHalfSales = salesData?.filter((item) => {
        const createdDate = new Date(item.created_at);
        const month = createdDate.getMonth() + 1;
        return createdDate.getFullYear() === year && month >= 7 && month <= 12;
      }) || [];

      logger.log(`${year}년 하반기 매출 데이터:`, secondHalfSales.length, "건");

      // 지점별 매출 계산
      const branchSales: { [key: string]: number } = {};
      secondHalfSales.forEach((item) => {
        const branch = item.branch || "미분류";
        branchSales[branch] = (branchSales[branch] || 0) + (item.payment_amount || 0);
      });

      // 전체 매출 계산
      const totalSales = secondHalfSales.reduce((sum, item) => sum + (item.payment_amount || 0), 0);

      logger.log(`${year}년 하반기 지점별 매출:`, branchSales);
      logger.log(`${year}년 하반기 전체 매출:`, totalSales);

      // 데이터베이스에서 기존 KPI 목표 데이터 조회
      const { data: existingKpiData, error: kpiError } = await supabase
        .from("kpi_targets")
        .select("*")
        .eq("year", year)
        .eq("period", "second_half");

      let finalData: KPIData[] = [];
      
      if (existingKpiData && existingKpiData.length > 0) {
        // 기존 데이터가 있으면 그것을 사용하고 current_amount만 업데이트
        finalData = existingKpiData.map(item => {
          let currentAmount = item.current_amount || 0;
          
          if (item.type === "total") {
            currentAmount = totalSales;
          } else if (item.type === "branch") {
            currentAmount = branchSales[item.name] || 0;
          }
          
          return {
            ...item,
            current_amount: currentAmount,
          };
        });
      } else {
        // 기존 데이터가 없으면 기본값으로 생성 (하드코딩된 값 제거)
        const filteredBranchNames = Object.keys(branchSales).filter(branchName => branchName !== "경영지원본부");
        
        finalData = filteredBranchNames.map(branchName => ({
          type: "branch",
          name: branchName,
          target_amount: 0, // 사용자가 설정할 수 있도록 0으로 초기화
          current_amount: branchSales[branchName] || 0,
          year: year,
          period: "second_half" as const,
        }));
        
        // 전체 매출 데이터 추가
        finalData.unshift({
          type: "total",
          name: "전체 매출",
          target_amount: 0, // 사용자가 설정할 수 있도록 0으로 초기화
          current_amount: totalSales,
          year: year,
          period: "second_half" as const,
        });
      }

      // 즉시 상태 업데이트 (강제 리렌더링)
      setSecondHalfKpiData([]); // 먼저 빈 배열로 설정
      setTimeout(() => {
        setSecondHalfKpiData(finalData); // 그 다음 실제 데이터로 설정
        setIsSecondHalfDataLoading(false); // 로딩 완료
        logger.log("하반기 데이터 즉시 로드 완료:", finalData);
      }, 10);
    } catch (error) {
      logger.error("하반기 데이터 즉시 로드 오류:", error);
      setSecondHalfKpiData([]);
      setIsSecondHalfDataLoading(false); // 오류 시에도 로딩 완료
    }
  };

  // 권한 확인
  useEffect(() => {
    if (!isLoading && (!user || (!user.is_admin && !user.is_super_admin))) {
      router.push("/");
    }
  }, [user, isLoading, router]);

  // 자동 기간 감지 및 실시간 업데이트
  useEffect(() => {
    const checkCurrentPeriod = () => {
      const currentMonth = new Date().getMonth() + 1;
      const currentPeriod = currentMonth <= 6 ? "first_half" : "second_half";
      
      if (selectedPeriod !== currentPeriod) {
        logger.log(`기간 자동 변경: ${selectedPeriod} → ${currentPeriod}`);
        setSelectedPeriod(currentPeriod);
        setEditing(false); // 편집 모드 해제
      }
    };

    // 페이지 로드 시 기간 확인
    checkCurrentPeriod();

    // 자동 새로고침 설정 (5분마다)
    let refreshInterval: NodeJS.Timeout | null = null;
    if (autoRefresh) {
      refreshInterval = setInterval(() => {
        logger.log("자동 새로고침 실행");
        fetchKPIData();
        if (user && (user.is_super_admin || user.is_admin)) {
          loadSecondHalfDataImmediately(selectedYear); // 하반기 데이터 즉시 새로고침
        }
        setLastUpdated(new Date());
      }, REFRESH_INTERVAL);
    }

    return () => {
      if (refreshInterval) {
        clearInterval(refreshInterval);
      }
    };
  }, [autoRefresh, selectedPeriod]);

  // 실제 매출 데이터 계산 (상반기/하반기) - 실시간 업데이트
  const calculateActualSales = async (year: number, period: "first_half" | "second_half") => {
    try {
      logger.log(`매출 데이터 계산 시작: ${year}년 ${period === "first_half" ? "상반기" : "하반기"}`);
      
      // 선택된 년도의 매출 데이터 조회
      const { data: salesData, error } = await supabase
        .from("customers")
        .select("branch, payment_amount, created_at")
        .eq("customer_type", "계약고객")
        .not("payment_amount", "is", null);

      if (error) {
        logger.error("매출 데이터 조회 오류:", error);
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

      // 상반기/하반기 전체 매출 계산
      const periodTotalSales = periodSales.reduce(
        (sum, item) => sum + (item.payment_amount || 0),
        0
      );

      // 상반기/하반기 지점별 매출 계산
      const periodBranchSales: { [key: string]: number } = {};
      periodSales.forEach((item) => {
        const branch = item.branch || "미분류";
        periodBranchSales[branch] =
          (periodBranchSales[branch] || 0) + (item.payment_amount || 0);
      });

      logger.log(`매출 계산 완료: 전체 ${periodTotalSales.toLocaleString()}원, 지점별:`, periodBranchSales);

      return {
        periodTotalSales,
        periodBranchSales,
      };
    } catch (error) {
      logger.error("매출 계산 오류:", error);
      return null;
    }
  };

  // KPI 데이터 로드
  const fetchKPIData = async (forceRefresh = false) => {
    try {
      if (forceRefresh) {
        setLoading(true);
      }
      
      logger.log(`KPI 데이터 로드 시작: ${selectedYear}년 ${selectedPeriod === "first_half" ? "상반기" : "하반기"}`);

      // 실시간 매출 데이터 계산
      const actualSales = await calculateActualSales(selectedYear, selectedPeriod);

      const { data, error } = await supabase
        .from("kpi_targets")
        .select("*")
        .eq("year", selectedYear)
        .eq("period", selectedPeriod)
        .order("type", { ascending: false }) // total이 먼저 오도록
        .order("name");

      if (error) {
        logger.error("KPI 데이터 조회 오류:", error);
        // 테이블이 없을 경우 기본 데이터 생성
        const defaultData = await getDefaultKPIData(actualSales, selectedPeriod);
        setKpiData(defaultData);
        return;
      }

      if (data && data.length > 0) {
        logger.log("KPI 데이터 로드됨:", data);
        // 실제 상반기/하반기 매출 데이터로 current_amount 업데이트 및 달성률 계산
        const updatedData = data.map((item) => {
          let currentAmount = item.current_amount || 0;
          
          if (actualSales) {
            if (item.type === "total") {
              currentAmount = actualSales.periodTotalSales;
            } else if (item.type === "branch") {
              currentAmount = actualSales.periodBranchSales[item.name] || 0;
            }
          }

          return {
            ...item,
            current_amount: currentAmount,
            // 달성률 계산
            achievement_rate: calculateAchievementRate(currentAmount, item.target_amount)
          };
        });
        logger.log("업데이트된 KPI 데이터:", updatedData);
        setKpiData(updatedData);
      } else {
        // 데이터가 없을 경우 기본 데이터 생성 후 데이터베이스에 저장
        const defaultData = await getDefaultKPIData(actualSales, selectedPeriod);
        
        // 기본 데이터를 데이터베이스에 저장
        const { error: insertError } = await supabase.from("kpi_targets").insert(
          defaultData.map(item => ({
            type: item.type,
            name: item.name,
            target_amount: item.target_amount,
            current_amount: item.current_amount,
            year: item.year,
            period: item.period,
            yearly_target_amount: item.yearly_target_amount,
            yearly_current_amount: item.yearly_current_amount,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }))
        );
        
        if (insertError) {
          logger.error("기본 KPI 데이터 저장 오류:", insertError);
        } else {
          logger.log("기본 KPI 데이터 저장 완료:", defaultData);
        }
        
        setKpiData(defaultData);
      }
    } catch (error) {
      logger.error("KPI 데이터 로드 오류:", error);
      const defaultData = await getDefaultKPIData(null, selectedPeriod);
      setKpiData(defaultData);
    } finally {
      setLoading(false);
    }
  };

  // 기본 KPI 데이터 생성
  const getDefaultKPIData = async (
    actualSales: {
      periodTotalSales: number;
      periodBranchSales: { [key: string]: number };
    } | null,
    period: "first_half" | "second_half"
  ): Promise<KPIData[]> => {
    // 실제 상반기/하반기 매출이 없으면 0으로 설정
    const periodTotalSales = actualSales?.periodTotalSales || 0;
    const periodAioSales = actualSales?.periodBranchSales["AIO지점"] || 0;
    const periodWidmeSales = (actualSales?.periodBranchSales["에듀바이저스"] || 0) + (actualSales?.periodBranchSales["위드업지점"] || 0);

    // 기본 목표 금액 (사용자가 설정할 수 있도록 0으로 초기화)
    const periodTargetTotal = 0; // 사용자가 설정
    const periodTargetAio = 0; // 사용자가 설정
    const periodTargetWidme = 0; // 사용자가 설정

    return [
      {
        type: "total",
        name: "전체 매출",
        target_amount: periodTargetTotal,
        yearly_target_amount: 6000000000, // 연간 목표
        current_amount: periodTotalSales,
        yearly_current_amount: 0, // 연간 매출은 별도 계산 필요
        year: selectedYear,
        period: period,
      },
      {
        type: "branch",
        name: "AIO지점",
        target_amount: periodTargetAio,
        yearly_target_amount: 1000000000, // 연간 목표
        current_amount: periodAioSales,
        yearly_current_amount: 0, // 연간 매출은 별도 계산 필요
        year: selectedYear,
        period: period,
      },
      {
        type: "branch",
        name: "에듀바이저스",
        target_amount: periodTargetWidme,
        yearly_target_amount: 960000000, // 연간 목표
        current_amount: periodWidmeSales,
        yearly_current_amount: 0, // 연간 매출은 별도 계산 필요
        year: selectedYear,
        period: period,
      },
    ];
  };

  // 메인 데이터 로드 (상반기/하반기 선택에 따라)
  useEffect(() => {
    if (user && user.is_super_admin) {
      fetchKPIData();
    }
  }, [user, selectedYear, selectedPeriod]);

  // 하반기 데이터 즉시 로드 (페이지 로드 시) - 강제 업데이트
  useEffect(() => {
    if (user && (user.is_super_admin || user.is_admin)) {
      // 즉시 실행
      loadSecondHalfDataImmediately(2025);
      
      // 추가로 약간의 지연 후 강제 업데이트
      const timeoutId1 = setTimeout(() => {
        loadSecondHalfDataImmediately(2025);
      }, 100);
      
      const timeoutId2 = setTimeout(() => {
        loadSecondHalfDataImmediately(2025);
      }, 500);
      
      return () => {
        clearTimeout(timeoutId1);
        clearTimeout(timeoutId2);
      };
    }
  }, [user]);

  // 연도 변경 시 하반기 데이터 업데이트
  useEffect(() => {
    if (user && (user.is_super_admin || user.is_admin) && selectedYear) {
      loadSecondHalfDataImmediately(selectedYear);
    }
  }, [user, selectedYear]);

  // DOM 업데이트 전에 하반기 데이터 즉시 로드 (useLayoutEffect)
  useLayoutEffect(() => {
    if (user && (user.is_super_admin || user.is_admin)) {
      loadSecondHalfDataImmediately(2025);
    }
  }, [user]);

  // 컴포넌트 마운트 시 즉시 실행 (의존성 없음)
  useEffect(() => {
    // 약간의 지연 후 실행 (user가 로드될 시간을 줌)
    const timeoutId = setTimeout(() => {
      if (user && (user.is_super_admin || user.is_admin)) {
        loadSecondHalfDataImmediately(2025);
      }
    }, 1000);
    
    return () => clearTimeout(timeoutId);
  }, []); // 빈 의존성 배열로 마운트 시에만 실행

  // KPI 데이터 저장
  const saveKPIData = async () => {
    try {
      setSaving(true);

      // 선택된 연도와 기간의 기존 데이터만 삭제
      await supabase.from("kpi_targets").delete()
        .eq("year", selectedYear)
        .eq("period", selectedPeriod);

      // 새 데이터 저장 (kpiData에 모든 데이터가 포함됨)
      const { error } = await supabase.from("kpi_targets").insert(
        kpiData.map((item) => ({
          type: item.type,
          name: item.name,
          target_amount: item.target_amount,
          current_amount: item.current_amount,
          year: selectedYear,
          period: selectedPeriod,
          yearly_target_amount: item.yearly_target_amount,
          yearly_current_amount: item.yearly_current_amount,
          updated_at: new Date().toISOString(),
        }))
      );

      if (error) {
        logger.error("KPI 데이터 저장 오류:", error);
        alert("KPI 데이터 저장에 실패했습니다.");
        return;
      }

      alert("KPI 목표가 성공적으로 저장되었습니다.");
      setEditing(false);
      // 데이터 새로고침하여 실제 매출 반영
      fetchKPIData();
    } catch (error) {
      logger.error("KPI 데이터 저장 오류:", error);
      alert("KPI 데이터 저장 중 오류가 발생했습니다.");
    } finally {
      setSaving(false);
    }
  };

  // 상반기/하반기 목표 금액 변경
  const updateTargetAmount = (index: number, value: string) => {
    const amount = parseInt(value.replace(/[^0-9]/g, "")) || 0;
    setKpiData((prev) =>
      prev.map((item, i) =>
        i === index
          ? { ...item, target_amount: amount }
          : item
      )
    );
  };

  // 지점별 매출 목표 금액 변경
  const updateSecondHalfTargetAmount = (index: number, value: string) => {
    const amount = parseInt(value.replace(/[^0-9]/g, "")) || 0;
    
    // secondHalfKpiData에서 해당 지점 찾기
    const branchData = secondHalfKpiData.filter(item => item.type === "branch");
    const targetItem = branchData[index];
    
    if (targetItem) {
      // kpiData에서 해당 지점 찾아서 업데이트
      setKpiData((prev) => {
        const updated = prev.map((item) => {
          if (item.type === "branch" && item.name === targetItem.name) {
            return { ...item, target_amount: amount };
          }
          return item;
        });
        
        // 만약 kpiData에 해당 지점이 없다면 추가
        const exists = prev.some(item => item.type === "branch" && item.name === targetItem.name);
        if (!exists) {
          updated.push({
            ...targetItem,
            target_amount: amount,
            year: selectedYear,
            period: selectedPeriod,
          });
        }
        
        return updated;
      });
      
      // secondHalfKpiData도 업데이트
      setSecondHalfKpiData((prev) => {
        return prev.map((item) => {
          if (item.type === "branch" && item.name === targetItem.name) {
            return { ...item, target_amount: amount };
          }
          return item;
        });
      });
    }
  };

  // 이전 기간 목표를 새 기간으로 복사
  const copyToNewPeriod = async (targetYear: number, targetPeriod: "first_half" | "second_half") => {
    try {
      // 현재 선택된 기간의 데이터를 가져와서 새 기간으로 복사
      const dataToCopy = kpiData.map((item) => ({
        type: item.type,
        name: item.name,
        target_amount: item.target_amount,
        yearly_target_amount: item.yearly_target_amount,
        current_amount: 0, // 새 기간이므로 매출은 0
        yearly_current_amount: 0,
        year: targetYear,
        period: targetPeriod,
      }));

      // 새 기간에 데이터 삽입
      const { error } = await supabase.from("kpi_targets").insert(dataToCopy);

      if (error) {
        logger.error("기간 복사 오류:", error);
        alert("새 기간 생성에 실패했습니다.");
        return;
      }

      alert(`${targetYear}년 ${targetPeriod === "first_half" ? "상반기" : "하반기"} KPI 목표가 생성되었습니다.`);
      setSelectedYear(targetYear);
      setSelectedPeriod(targetPeriod);
    } catch (error) {
      logger.error("기간 복사 오류:", error);
      alert("새 기간 생성 중 오류가 발생했습니다.");
    }
  };

  // 금액 포맷팅
  const formatAmount = (amount: number) => {
    return amount.toLocaleString("ko-KR");
  };

  // 진행률 계산
  const getProgressPercentage = (current: number, target: number) => {
    return target > 0 ? Math.min((current / target) * 100, 100) : 0;
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">로딩 중...</p>
        </div>
      </div>
    );
  }

  if (!user || (!user.is_admin && !user.is_super_admin)) {
    return (
      <div className=" max-w-6xl mx-auto min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-500 text-6xl mb-4">🚫</div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            접근 권한 없음
          </h2>
          <p className="text-gray-600">
            슈퍼 어드민만 접근할 수 있는 페이지입니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto min-h-screen bg-gray-50">
      <div className=" mx-auto py-8">
        {/* 헤더 */}
        <div className="bg-white/80 backdrop-blur-sm rounded-3xl shadow-xl border border-slate-200/50 p-8 mb-8">
          {/* 첫 번째 줄: 제목과 연도 선택 */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center space-x-4">
              <div className="w-14 h-14 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-2xl flex items-center justify-center shadow-lg">
                <Target className="w-7 h-7 text-white" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h1 className="text-3xl font-bold bg-gradient-to-r from-slate-800 to-slate-600 bg-clip-text text-transparent">
                    KPI 목표 관리
                  </h1>
                  <div className="flex items-center space-x-3">
                    {/* 자동 새로고침 토글 */}
                    <div className="flex items-center space-x-2">
                      <label className="text-xs text-slate-500">자동 새로고침</label>
                      <button
                        onClick={() => setAutoRefresh(!autoRefresh)}
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                          autoRefresh ? 'bg-blue-600' : 'bg-gray-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                            autoRefresh ? 'translate-x-5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                    {/* 수동 새로고침 버튼 */}
                    <button
                      onClick={() => {
                        fetchKPIData(true);
                        if (user && (user.is_super_admin || user.is_admin)) {
                          loadSecondHalfDataImmediately(selectedYear); // 하반기 데이터 즉시 새로고침
                        }
                      }}
                      className="p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                      title="새로고침"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                      </svg>
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between mt-1">
                  <p className="text-slate-500 text-sm font-medium">
                    매출 목표 및 KPI 설정을 관리합니다
                  </p>
                  {lastUpdated && (
                    <p className="text-xs text-slate-400">
                      마지막 업데이트: {lastUpdated.toLocaleTimeString('ko-KR')}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* 연도 및 기간 선택 */}
            <div className="flex items-center space-x-3 rounded-2xl px-4 py-3">
              <label className="text-sm font-semibold text-slate-700">
                연도
              </label>
              <select
                value={selectedYear}
                onChange={(e) => {
                  setSelectedYear(parseInt(e.target.value));
                  setEditing(false);
                }}
                className="bg-white border-0 rounded-xl px-4 py-2 text-sm font-medium text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none shadow-sm"
                disabled={editing}
              >
                {[2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030].map(
                  (year) => (
                    <option key={year} value={year}>
                      {year}년
                    </option>
                  )
                )}
              </select>
              
              <label className="text-sm font-semibold text-slate-700">
                기간
              </label>
              <select
                value={selectedPeriod}
                onChange={(e) => {
                  setSelectedPeriod(e.target.value as "first_half" | "second_half");
                  setEditing(false);
                }}
                className="bg-white border-0 rounded-xl px-4 py-2 text-sm font-medium text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none shadow-sm"
                disabled={editing}
              >
                <option value="first_half">상반기 (1-6월)</option>
                <option value="second_half">하반기 (7-12월)</option>
              </select>
            </div>
          </div>

          {/* 두 번째 줄: 액션 버튼들 */}
          <div className="flex justify-end">
            <div className="flex items-center space-x-3">
              {!editing ? (
                <button
                  onClick={async () => {
                    setEditing(true);
                    await fetchKPIData(); // 편집 모드 진입 시 현재 데이터베이스 데이터 로드
                    await loadSecondHalfDataImmediately(selectedYear); // 하반기 데이터 로드
                    
                    // 하반기 지점별 데이터를 kpiData에 병합
                    const branchData = secondHalfKpiData.filter(item => item.type === "branch");
                    setKpiData(prev => {
                      // 기존 지점별 데이터 제거 후 새 데이터 추가
                      const filtered = prev.filter(item => item.type !== "branch");
                      return [...filtered, ...branchData.map(item => ({
                        ...item,
                        year: selectedYear,
                        period: selectedPeriod,
                      }))];
                    });
                  }}
                  className="flex items-center space-x-3 px-6 py-3 bg-gradient-to-r from-blue-500 to-indigo-600 text-white rounded-xl hover:from-blue-600 hover:to-indigo-700 transition-all duration-200 shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 font-semibold"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>편집</span>
                </button>
              ) : (
                <>
                  <button
                    onClick={() => {
                      setEditing(false);
                      fetchKPIData(); // 원래 데이터로 복원
                    }}
                    className="px-6 py-3 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-200 transition-all duration-200 font-semibold shadow-sm"
                  >
                    취소
                  </button>
                  <button
                    onClick={saveKPIData}
                    disabled={saving}
                    className="flex items-center space-x-3 px-6 py-3 bg-gradient-to-r from-emerald-500 to-teal-600 text-white rounded-xl hover:from-emerald-600 hover:to-teal-700 transition-all duration-200 shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 disabled:opacity-50 disabled:transform-none disabled:shadow-lg font-semibold"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? "저장 중..." : "저장"}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* KPI 목표 목록 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 전체 매출 */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <div className="flex items-center space-x-3 mb-6">
            <DollarSign className="w-6 h-6 text-green-600" />
            <h3 className="text-lg font-semibold text-gray-900">전체 매출</h3>
          </div>

          <div className="space-y-6">
            {/* 상반기/하반기 목표 */}
            <div className="p-4 bg-blue-50 rounded-xl">
              <h4 className="text-sm font-semibold text-green-900 mb-3">
                {selectedPeriod === "first_half" ? "상반기" : "하반기"} 목표 ({selectedYear}년)
              </h4>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    {selectedPeriod === "first_half" ? "상반기" : "하반기"} 목표 금액
                  </label>
                  {editing ? (
                    <input
                      type="text"
                      value={formatAmount(kpiData[0]?.target_amount || 0)}
                      onChange={(e) => updateTargetAmount(0, e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      placeholder="목표 금액을 입력하세요"
                    />
                  ) : (
                    <div className="text-base font-semibold text-gray-900">
                      {formatAmount(kpiData[0]?.target_amount || 0)}원
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    누적 매출
                  </label>
                  <div className="text-base font-semibold">
                    {formatAmount(kpiData[0]?.current_amount || 0)}원
                  </div>
                  <div className="text-xs text-gray-500 mt-1">
                    {selectedYear}년{" "}
                    {selectedPeriod === "first_half" 
                      ? "1월~6월 누적" 
                      : "7월~12월 누적"}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs text-gray-600 mb-1">
                    <span>진행률</span>
                    <span className="font-semibold">
                      {getProgressPercentage(
                        kpiData[0]?.current_amount || 0,
                        kpiData[0]?.target_amount || 0
                      ).toFixed(0)}
                      %
                    </span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-green-500 h-2 rounded-full transition-all duration-300"
                      style={{
                        width: `${getProgressPercentage(
                          kpiData[0]?.current_amount || 0,
                          kpiData[0]?.target_amount || 0
                        )}%`,
                      }}
                    ></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 지점별 매출 */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <div className="flex items-center space-x-3 mb-6">
            <TrendingUp className="w-6 h-6 text-purple-600" />
            <h3 className="text-lg font-semibold text-gray-900">
              지점별 매출 (하반기)
            </h3>
          </div>

          <div className="space-y-6">
            {(() => {
              const branchData = secondHalfKpiData.filter(item => item.type === "branch");
              
              if (isSecondHalfDataLoading) {
                return (
                  <div className="text-center py-8 text-gray-500">
                    하반기 데이터를 로드 중입니다...
                  </div>
                );
              } else if (secondHalfKpiData.length === 0) {
                return (
                  <div className="text-center py-8 text-gray-500">
                    하반기 매출 데이터가 없습니다.
                  </div>
                );
              } else if (branchData.length === 0) {
                return (
                  <div className="text-center py-8 text-gray-500">
                    하반기 매출 데이터가 없습니다.
                  </div>
                );
              } else {
                return branchData.map((item, index) => (
              <div
                key={index}
                className="p-4 border border-gray-200 rounded-xl"
              >
                <div className="flex items-center justify-between mb-4">
                  <h4 className="font-medium text-gray-900">{item.name}</h4>
                  <span className="text-sm text-gray-500">
                    {item.name === "AIO지점" ? "3팀" : "1팀"}
                  </span>
                </div>

                <div className="space-y-3">
                  {/* 상반기/하반기 목표 */}
                  <div className="bg-green-50 p-3 rounded-lg">
                    <div className="text-xs font-semibold text-green-900 mb-2">
                      하반기 목표 ({selectedYear}년)
                    </div>
                    <div className="grid grid-cols-2 gap-3 mb-2">
                      <div>
                        <div className="text-xs text-gray-600">목표</div>
                        {editing ? (
                          <input
                            type="text"
                            value={item.target_amount.toString()}
                            onChange={(e) => updateSecondHalfTargetAmount(index, e.target.value)}
                            className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500"
                            placeholder="목표 금액을 입력하세요"
                          />
                        ) : (
                          <div className="text-sm font-semibold">
                            {formatAmount(item.target_amount)}원
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="text-xs text-gray-600">누적</div>
                        <div className="text-sm font-semibold text-green-600">
                          {formatAmount(item.current_amount)}원
                        </div>
                        <div className="text-xs text-gray-500 mt-1">
                          {selectedYear}년{" "}
                          {selectedPeriod === "first_half" 
                            ? "1월~6월 누적" 
                            : "7월~12월 누적"}
                        </div>
                      </div>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-1.5 mb-1">
                      <div
                        className="bg-green-500 h-1.5 rounded-full transition-all duration-300"
                        style={{
                          width: `${getProgressPercentage(
                            item.current_amount,
                            item.target_amount
                          )}%`,
                        }}
                      ></div>
                    </div>
                    <div className="text-xs text-right text-gray-600">
                      {getProgressPercentage(
                        item.current_amount,
                        item.target_amount
                      ).toFixed(0)}
                      %
                    </div>
                  </div>
                </div>
              </div>
                ));
              }
            })()}
          </div>
        </div>
      </div>

      {/* 전체 진행률 요약 */}
      <div className="mt-6 bg-gradient-to-r from-green-50 to-emerald-50 rounded-xl border border-green-100 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-lg font-semibold text-gray-900">
              {selectedPeriod === "first_half" ? "상반기" : "하반기"} 목표 달성률
            </h4>
            <p className="text-sm text-gray-600 mt-1">
              {selectedYear}년{" "}
              {selectedPeriod === "first_half" 
                ? "1월~6월 누적" 
                : "7월~12월 누적"}
            </p>
          </div>
          <div className="text-right">
            <div className={`text-3xl font-bold ${getAchievementColor(
              calculateAchievementRate(
                kpiData[0]?.current_amount || 0,
                kpiData[0]?.target_amount || 0
              )
            ).split(' ')[0]}`}>
              {calculateAchievementRate(
                kpiData[0]?.current_amount || 0,
                kpiData[0]?.target_amount || 0
              ).toFixed(1)}%
            </div>
            <div className="text-sm text-gray-500">
              {selectedPeriod === "first_half" ? "상반기" : "하반기"} 목표 대비 달성률
            </div>
            <div className="text-xs text-gray-400 mt-1">
              실시간 업데이트
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
