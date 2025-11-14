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
  const [totalTargetInput, setTotalTargetInput] = useState<string>('');
  const [managerTargetInput, setManagerTargetInput] = useState<string>('');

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

  // 하반기 데이터만 가져오는 함수 (즉시 로드 버전) - 사용하지 않음
  const fetchSecondHalfData = async () => {
    // 이 함수는 더 이상 사용하지 않음
    // fetchKPIData 함수가 상반기/하반기 모두 처리
  };

  // 하반기 데이터 즉시 로드 함수 (고정된 년도 사용)
  const loadSecondHalfDataImmediately = async (year: number = 2025) => {
    try {
      logger.log(`하반기 데이터 즉시 로드 시작: ${year}년`);
      setIsSecondHalfDataLoading(true);
      
      // 직접 데이터베이스에서 하반기 매출 조회 (담당자별)
      const { data: salesData, error } = await supabase
        .from("customers")
        .select("manager, payment_amount, created_at")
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

      // 담당자별 매출 계산
      const managerSales: { [key: string]: number } = {};
      secondHalfSales.forEach((item) => {
        const manager = item.manager || "미분류";
        managerSales[manager] = (managerSales[manager] || 0) + (item.payment_amount || 0);
      });

      // 전체 매출 계산
      const totalSales = secondHalfSales.reduce((sum, item) => sum + (item.payment_amount || 0), 0);

      logger.log(`${year}년 하반기 담당자별 매출:`, managerSales);
      logger.log(`${year}년 하반기 전체 매출:`, totalSales);

      // 데이터베이스에서 기존 KPI 목표 데이터 조회
      const { data: existingKpiData, error: kpiError } = await supabase
        .from("kpi_targets")
        .select("*")
        .eq("year", year)
        .eq("period", "second_half");

      const finalData: KPIData[] = [];
      
      // 지점명 목록 (제외할 지점들)
      const branchNames = ["AIO지점", "위드업지점", "에듀바이저스", "경영지원본부", "브랜드마케팅본부"];
      
      if (existingKpiData && existingKpiData.length > 0) {
        // 전체 매출 데이터 찾기
        const totalData = existingKpiData.find(item => item.type === "total");
        
        // 담당자별 데이터 필터링 (지점명 제외, 실제 매출 데이터에 있는 담당자만 포함)
        const managerDataFromDB = existingKpiData.filter(item => 
          item.type === "branch" && 
          !branchNames.includes(item.name) &&
          Object.keys(managerSales).includes(item.name)
        );
        
        // 담당자별 데이터 수집
        const managerItems: KPIData[] = [];
        Object.keys(managerSales).forEach(managerName => {
          // 데이터베이스에서 해당 담당자 데이터 찾기
          const existingData = managerDataFromDB.find(item => item.name === managerName);
          
          if (existingData) {
            // 기존 데이터가 있으면 목표 금액은 유지하고 매출만 업데이트
            managerItems.push({
              ...existingData,
              current_amount: managerSales[managerName] || 0,
            });
          } else {
            // 기존 데이터가 없으면 새로 생성
            managerItems.push({
              type: "branch",
              name: managerName,
              target_amount: 0,
              current_amount: managerSales[managerName] || 0,
              year: year,
              period: "second_half" as const,
            });
          }
        });
        
        // 담당자별 매출 합계 계산
        const totalManagerSales = managerItems.reduce(
          (sum, item) => sum + (item.current_amount || 0),
          0
        );
        
        // 담당자별 목표 합계 계산
        const totalManagerTarget = managerItems.reduce(
          (sum, item) => sum + (item.target_amount || 0),
          0
        );
        
        // 전체 매출 추가 (담당자별 매출 합계)
        if (totalData) {
          finalData.push({
            ...totalData,
            target_amount: totalManagerTarget, // 담당자별 목표 합계
            current_amount: totalManagerSales, // 담당자별 매출 합계
          });
        } else {
          finalData.push({
            type: "total",
            name: "전체 매출",
            target_amount: totalManagerTarget, // 담당자별 목표 합계
            current_amount: totalManagerSales, // 담당자별 매출 합계
            year: year,
            period: "second_half" as const,
          });
        }
        
        // 담당자별 데이터 추가
        finalData.push(...managerItems);
      } else {
        // 기존 데이터가 없으면 담당자별 데이터 생성
        const managerNames = Object.keys(managerSales);
        
        const managerItems: KPIData[] = managerNames.map(managerName => ({
          type: "branch",
          name: managerName,
          target_amount: 0, // 사용자가 설정할 수 있도록 0으로 초기화
          current_amount: managerSales[managerName] || 0,
          year: year,
          period: "second_half" as const,
        }));
        
        // 담당자별 매출 합계 계산
        const totalManagerSales = managerItems.reduce(
          (sum, item) => sum + (item.current_amount || 0),
          0
        );
        
        // 담당자별 목표 합계 계산
        const totalManagerTarget = managerItems.reduce(
          (sum, item) => sum + (item.target_amount || 0),
          0
        );
        
        // 전체 매출 데이터 추가 (담당자별 매출 합계)
        finalData.unshift({
          type: "total",
          name: "전체 매출",
          target_amount: totalManagerTarget, // 담당자별 목표 합계
          current_amount: totalManagerSales, // 담당자별 매출 합계
          year: year,
          period: "second_half" as const,
        });
        
        // 담당자별 데이터 추가
        finalData.push(...managerItems);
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
      
      // 선택된 년도의 매출 데이터 조회 (담당자별)
      const { data: salesData, error } = await supabase
        .from("customers")
        .select("manager, payment_amount, created_at")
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

      // 상반기/하반기 담당자별 매출 계산
      const periodManagerSales: { [key: string]: number } = {};
      periodSales.forEach((item) => {
        const manager = item.manager || "미분류";
        periodManagerSales[manager] =
          (periodManagerSales[manager] || 0) + (item.payment_amount || 0);
      });

      logger.log(`매출 계산 완료: 전체 ${periodTotalSales.toLocaleString()}원, 담당자별:`, periodManagerSales);

      return {
        periodTotalSales,
        periodBranchSales: periodManagerSales, // 호환성을 위해 유지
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
        
        // 지점명 목록 (제외할 지점들)
        const branchNames = ["AIO지점", "위드업지점", "에듀바이저스", "경영지원본부", "브랜드마케팅본부"];
        
        // 전체 매출 데이터 찾기
        const totalData = data.find(item => item.type === "total");
        
        // 담당자별 데이터 필터링 (지점명 제외, 실제 매출 데이터에 있는 담당자만 포함)
        const actualManagerNames = actualSales ? Object.keys(actualSales.periodBranchSales) : [];
        const managerDataFromDB = data.filter(item => 
          item.type === "branch" && 
          !branchNames.includes(item.name) &&
          actualManagerNames.includes(item.name)
        );
        
        // 실제 매출 데이터 기준으로 담당자별 데이터 생성
        const finalData: KPIData[] = [];
        const managerItems: KPIData[] = [];
        
        // 실제 매출 데이터에 있는 담당자별 데이터 추가/업데이트
        if (actualSales && actualSales.periodBranchSales) {
          Object.keys(actualSales.periodBranchSales).forEach(managerName => {
            // 데이터베이스에서 해당 담당자 데이터 찾기
            const existingData = managerDataFromDB.find(item => item.name === managerName);
            
            if (existingData) {
              // 기존 데이터가 있으면 목표 금액은 유지하고 매출만 업데이트
              managerItems.push({
                ...existingData,
                current_amount: actualSales.periodBranchSales[managerName] || 0,
              });
            } else {
              // 기존 데이터가 없으면 새로 생성
              managerItems.push({
                type: "branch",
                name: managerName,
                target_amount: 0,
                yearly_target_amount: 0,
                current_amount: actualSales.periodBranchSales[managerName] || 0,
                yearly_current_amount: 0,
                year: selectedYear,
                period: selectedPeriod,
              });
            }
          });
        }
        
        // 담당자별 매출 합계 계산
        const totalManagerSales = managerItems.reduce(
          (sum, item) => sum + (item.current_amount || 0),
          0
        );
        
        // 담당자별 목표 합계 계산
        const totalManagerTarget = managerItems.reduce(
          (sum, item) => sum + (item.target_amount || 0),
          0
        );
        
        // 전체 매출 추가 (데이터베이스에서 가져온 목표 값 사용, 매출만 담당자별 합계로 업데이트)
        if (totalData) {
          finalData.push({
            ...totalData,
            target_amount: totalData.target_amount || 0, // 데이터베이스에서 가져온 전체 매출 목표 사용
            current_amount: totalManagerSales, // 담당자별 매출 합계로 업데이트
          });
        } else {
          finalData.push({
            type: "total",
            name: "전체 매출",
            target_amount: 0, // 기본값
            yearly_target_amount: 0,
            current_amount: totalManagerSales, // 담당자별 매출 합계
            yearly_current_amount: 0,
            year: selectedYear,
            period: selectedPeriod,
          });
        }
        
        // 담당자별 데이터 추가
        finalData.push(...managerItems);
        
        logger.log("업데이트된 KPI 데이터 (담당자별):", finalData);
        logger.log("담당자별 매출 합계:", totalManagerSales);
        setKpiData(finalData);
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

  // 기본 KPI 데이터 생성 (담당자별)
  const getDefaultKPIData = async (
    actualSales: {
      periodTotalSales: number;
      periodBranchSales: { [key: string]: number };
    } | null,
    period: "first_half" | "second_half"
  ): Promise<KPIData[]> => {
    // 담당자별 매출 데이터
    const periodManagerSales = actualSales?.periodBranchSales || {};
    const managerNames = Object.keys(periodManagerSales);

    // 담당자별 항목 추가
    const managerItems: KPIData[] = managerNames.map(managerName => ({
      type: "branch",
      name: managerName,
      target_amount: 0, // 사용자가 설정
      yearly_target_amount: 0, // 사용자가 설정
      current_amount: periodManagerSales[managerName] || 0,
      yearly_current_amount: 0,
      year: selectedYear,
      period: period,
    }));

    // 담당자별 매출 합계 계산
    const totalManagerSales = managerItems.reduce(
      (sum, item) => sum + (item.current_amount || 0),
      0
    );
    
    // 담당자별 목표 합계 계산
    const totalManagerTarget = managerItems.reduce(
      (sum, item) => sum + (item.target_amount || 0),
      0
    );

    // 전체 매출 항목 (담당자별 매출 합계)
    const result: KPIData[] = [
      {
        type: "total",
        name: "전체 매출",
        target_amount: totalManagerTarget, // 담당자별 목표 합계
        yearly_target_amount: 0, // 사용자가 설정
        current_amount: totalManagerSales, // 담당자별 매출 합계
        yearly_current_amount: 0, // 연간 매출은 별도 계산 필요
        year: selectedYear,
        period: period,
      },
      ...managerItems, // 담당자별 항목 추가
    ];

    return result;
  };

  // 메인 데이터 로드 (상반기/하반기 선택에 따라)
  useEffect(() => {
    if (user && user.is_super_admin) {
      setTotalTargetInput(''); // 입력 필드 초기화
      setManagerTargetInput(''); // 입력 필드 초기화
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

      // 지점명 목록 (제외할 지점들)
      const branchNames = ["AIO지점", "위드업지점", "에듀바이저스", "경영지원본부", "브랜드마케팅본부"];

      // 담당자별 데이터만 필터링 (지점명 제외)
      const managerData = kpiData.filter(item => 
        item.type === "branch" && !branchNames.includes(item.name)
      );
      
      // 담당자별 매출 합계 계산
      const totalManagerSales = managerData.reduce(
        (sum, item) => sum + (item.current_amount || 0),
        0
      );
      
      // 전체 매출 데이터 가져오기 (사용자가 수정한 값 사용)
      const totalData = kpiData.find(item => item.type === "total");
      const totalTargetAmount = totalData?.target_amount || 0;
      const totalCurrentAmount = totalData?.current_amount || totalManagerSales;

      // 선택된 연도와 기간의 기존 데이터만 삭제 (지점 데이터 포함)
      await supabase.from("kpi_targets").delete()
        .eq("year", selectedYear)
        .eq("period", selectedPeriod);

      // 저장할 데이터 준비 (전체 매출 + 담당자별 데이터만)
      const dataToSave: KPIData[] = [
        {
          type: "total",
          name: "전체 매출",
          target_amount: totalTargetAmount, // 사용자가 설정한 전체 매출 목표
          current_amount: totalCurrentAmount, // 담당자별 매출 합계
          year: selectedYear,
          period: selectedPeriod,
          yearly_target_amount: totalData?.yearly_target_amount || 0,
          yearly_current_amount: totalData?.yearly_current_amount || 0,
        },
        ...managerData, // 담당자별 데이터만 저장
      ];

      logger.log("저장할 KPI 데이터:", dataToSave);

      // 새 데이터 저장 (담당자별 데이터만)
      const { error } = await supabase.from("kpi_targets").insert(
        dataToSave.map((item) => ({
          type: item.type,
          name: item.name,
          target_amount: item.target_amount,
          current_amount: item.current_amount,
          year: selectedYear,
          period: selectedPeriod,
          yearly_target_amount: item.yearly_target_amount || 0,
          yearly_current_amount: item.yearly_current_amount || 0,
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

  // 전체 매출 목표 금액 변경
  const updateTotalTargetAmount = (value: string) => {
    const amount = parseInt(value.replace(/[^0-9]/g, "")) || 0;
    setKpiData((prev) =>
      prev.map((item) =>
        item.type === "total"
          ? { ...item, target_amount: amount }
          : item
      )
    );
    logger.log("전체 매출 목표 변경:", amount);
  };
  
  // 담당자별 매출 합계 목표 금액 변경
  const updateManagerTotalTargetAmount = (value: string) => {
    const amount = parseInt(value.replace(/[^0-9]/g, "")) || 0;
    
    setKpiData((prev) => {
      const managerData = prev.filter(item => item.type === "branch");
      const totalCurrentTarget = managerData.reduce(
        (sum, item) => sum + (item.target_amount || 0),
        0
      );
      
      // 기존 목표 합계가 0이면 모든 담당자에게 동일하게 분배
      if (totalCurrentTarget === 0) {
        const managerCount = managerData.length;
        const perManagerTarget = managerCount > 0 ? Math.round(amount / managerCount) : 0;
        
        const updated = prev.map((item) => {
          if (item.type === "branch") {
            return {
              ...item,
              target_amount: perManagerTarget,
            };
          }
          return item;
        });
        
        // 담당자별 매출 합계 계산
        const totalManagerSales = updated
          .filter(i => i.type === "branch")
          .reduce((sum, i) => sum + (i.current_amount || 0), 0);
        
        // 전체 매출의 current_amount만 업데이트
        return updated.map((item) => {
          if (item.type === "total") {
            return {
              ...item,
              current_amount: totalManagerSales,
              // target_amount는 유지 (사용자가 별도로 설정)
            };
          }
          return item;
        });
      }
      
      // 기존 목표 합계와 새 목표 합계의 비율 계산
      const ratio = amount / totalCurrentTarget;
      
      // 각 담당자 목표를 비율에 맞게 조정
      const updated = prev.map((item) => {
        if (item.type === "branch") {
          const newTarget = Math.round((item.target_amount || 0) * ratio);
          return {
            ...item,
            target_amount: newTarget,
          };
        }
        return item;
      });
      
      // 담당자별 매출 합계 계산
      const totalManagerSales = updated
        .filter(i => i.type === "branch")
        .reduce((sum, i) => sum + (i.current_amount || 0), 0);
      
      // 전체 매출의 current_amount만 업데이트 (target_amount는 유지)
      return updated.map((item) => {
        if (item.type === "total") {
          return {
            ...item,
            current_amount: totalManagerSales,
            // target_amount는 유지 (사용자가 별도로 설정)
          };
        }
        return item;
      });
    });
    
    logger.log("담당자별 매출 합계 목표 변경:", amount);
  };

  // 담당자별 매출 목표 금액 변경
  const updateManagerTargetAmount = (index: number, value: string) => {
    const amount = parseInt(value.replace(/[^0-9]/g, "")) || 0;
    
    // kpiData에서 담당자별 데이터 찾기
    const managerData = kpiData.filter(item => item.type === "branch");
    const targetItem = managerData[index];
    
    if (targetItem) {
      // kpiData에서 해당 담당자 찾아서 업데이트
      setKpiData((prev) => {
        const updated = prev.map((item) => {
          if (item.type === "branch" && item.name === targetItem.name) {
            return { ...item, target_amount: amount };
          }
          return item;
        });
        
        // 만약 kpiData에 해당 담당자가 없다면 추가
        const exists = prev.some(item => item.type === "branch" && item.name === targetItem.name);
        if (!exists) {
          updated.push({
            ...targetItem,
            target_amount: amount,
            year: selectedYear,
            period: selectedPeriod,
          });
        }
        
        // 담당자별 목표 합계 계산
        const managerItems = updated.filter(item => item.type === "branch");
        const totalManagerTarget = managerItems.reduce(
          (sum, item) => sum + (item.target_amount || 0),
          0
        );
        
        // 담당자별 매출 합계 계산
        const totalManagerSales = managerItems.reduce(
          (sum, item) => sum + (item.current_amount || 0),
          0
        );
        
        // 전체 매출 업데이트 (담당자별 합계로 자동 계산)
        return updated.map((item) => {
          if (item.type === "total") {
            return {
              ...item,
              target_amount: totalManagerTarget, // 담당자별 목표 합계
              current_amount: totalManagerSales, // 담당자별 매출 합계
            };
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
                    setTotalTargetInput(''); // 입력 필드 초기화
                    setManagerTargetInput(''); // 입력 필드 초기화
                    await fetchKPIData(); // 편집 모드 진입 시 현재 데이터베이스 데이터 로드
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
                      setTotalTargetInput(''); // 입력 필드 초기화
                      setManagerTargetInput(''); // 입력 필드 초기화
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
            <div>
              <h3 className="text-lg font-semibold text-gray-900">전체 매출</h3>
              <p className="text-xs text-gray-500">
                {selectedPeriod === "first_half" ? "상반기" : "하반기"} ({selectedYear}년)
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {(() => {
              // 전체 매출 데이터 찾기
              const totalData = kpiData.find(item => item.type === "total");
              const targetAmount = totalData?.target_amount || 0;
              const currentAmount = totalData?.current_amount || 0;
              const progress = getProgressPercentage(currentAmount, targetAmount);
              
              if (loading) {
                return (
                  <div className="text-center py-8 text-gray-500">
                    데이터를 로드 중입니다...
                  </div>
                );
              }
              
              return (
                <>
                  <div className="flex justify-between items-center mb-2">
                    <div className="flex-1">
                      {editing ? (
                        <div className="space-y-2">
                          <div>
                            <label className="text-xs text-gray-600 mb-1 block">목표 금액</label>
                            <input
                              key={`total-target-input-${selectedYear}-${selectedPeriod}`}
                              type="text"
                              value={totalTargetInput}
                              onChange={(e) => {
                                const inputValue = e.target.value;
                                // 콤마 제거 후 숫자만 추출
                                const numericValue = inputValue.replace(/[^0-9]/g, '');
                                
                                // 입력 필드에 입력된 값 그대로 표시
                                setTotalTargetInput(inputValue);
                                
                                // 숫자만 추출하여 상태 업데이트
                                if (numericValue) {
                                  updateTotalTargetAmount(numericValue);
                                } else {
                                  updateTotalTargetAmount('0');
                                }
                              }}
                              onBlur={(e) => {
                                // 포커스를 잃을 때 숫자만 남기고 포맷팅
                                const numericValue = totalTargetInput.replace(/[^0-9]/g, '');
                                if (numericValue) {
                                  const num = parseInt(numericValue, 10);
                                  if (!isNaN(num) && num > 0) {
                                    const formatted = num.toLocaleString('ko-KR');
                                    setTotalTargetInput(formatted);
                                  } else {
                                    setTotalTargetInput('');
                                  }
                                } else {
                                  setTotalTargetInput('');
                                }
                              }}
                              onFocus={(e) => {
                                // 포커스를 받을 때 현재 값을 숫자만으로 표시 (편집하기 쉽게)
                                if (targetAmount > 0) {
                                  // 포맷팅 제거하여 숫자만 표시
                                  setTotalTargetInput(String(targetAmount));
                                } else {
                                  setTotalTargetInput('');
                                }
                                // 입력 필드 전체 선택
                                setTimeout(() => e.target.select(), 0);
                              }}
                              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                              placeholder="목표 금액을 입력하세요"
                            />
                          </div>
                          <div className="text-sm font-semibold text-green-600">
                            누적: {formatAmount(currentAmount)}원
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="text-sm text-gray-600">
                            목표: {formatAmount(targetAmount)}원
                          </div>
                          <div className="text-sm font-semibold text-green-600 mt-1">
                            누적: {formatAmount(currentAmount)}원
                          </div>
                        </>
                      )}
                    </div>
                    <div className="text-right ml-4">
                      <div className="text-2xl font-bold text-gray-900">
                        {progress.toFixed(0)}%
                      </div>
                    </div>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-4">
                    <div
                      className="bg-green-500 h-4 rounded-full transition-all duration-300"
                      style={{
                        width: `${progress}%`,
                      }}
                    ></div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>

        {/* 담당자별 매출 합계 */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <div className="flex items-center space-x-3 mb-6">
            <TrendingUp className="w-6 h-6 text-purple-600" />
            <div>
              <h3 className="text-lg font-semibold text-gray-900">
                담당자별 매출 합계
              </h3>
              <p className="text-xs text-gray-500">
                {selectedPeriod === "first_half" ? "상반기" : "하반기"} ({selectedYear}년)
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {(() => {
              const managerData = kpiData.filter(item => item.type === "branch");
              
              // 담당자별 매출 합계 계산
              const totalManagerSales = managerData.reduce(
                (sum, item) => sum + (item.current_amount || 0),
                0
              );
              
              // 담당자별 목표 합계 계산
              const totalManagerTarget = managerData.reduce(
                (sum, item) => sum + (item.target_amount || 0),
                0
              );
              
              // 진행률 계산
              const managerProgress = getProgressPercentage(totalManagerSales, totalManagerTarget);
              
              if (loading) {
                return (
                  <div className="text-center py-8 text-gray-500">
                    {selectedPeriod === "first_half" ? "상반기" : "하반기"} 데이터를 로드 중입니다...
                  </div>
                );
              } else if (kpiData.length === 0) {
                return (
                  <div className="text-center py-8 text-gray-500">
                    {selectedPeriod === "first_half" ? "상반기" : "하반기"} 매출 데이터가 없습니다.
                  </div>
                );
              } else if (managerData.length === 0) {
                return (
                  <div className="text-center py-8 text-gray-500">
                    담당자별 매출 데이터가 없습니다.
                  </div>
                );
              } else {
                return (
                  <>
                    <div className="flex justify-between items-center mb-2">
                      <div className="flex-1">
                        {editing ? (
                          <div className="space-y-2">
                            <div>
                              <label className="text-xs text-gray-600 mb-1 block">목표 금액</label>
                              <input
                                key={`manager-total-target-input-${selectedYear}-${selectedPeriod}`}
                                type="text"
                                value={managerTargetInput}
                                onChange={(e) => {
                                  const inputValue = e.target.value;
                                  // 콤마 제거 후 숫자만 추출
                                  const numericValue = inputValue.replace(/[^0-9]/g, '');
                                  
                                  // 입력 필드에 입력된 값 그대로 표시 (포맷팅은 나중에)
                                  setManagerTargetInput(inputValue);
                                  
                                  // 숫자만 추출하여 상태 업데이트
                                  if (numericValue) {
                                    updateManagerTotalTargetAmount(numericValue);
                                  } else {
                                    updateManagerTotalTargetAmount('0');
                                  }
                                }}
                                onBlur={(e) => {
                                  // 포커스를 잃을 때 숫자만 남기고 포맷팅
                                  const numericValue = managerTargetInput.replace(/[^0-9]/g, '');
                                  if (numericValue) {
                                    const num = parseInt(numericValue, 10);
                                    if (!isNaN(num) && num > 0) {
                                      const formatted = num.toLocaleString('ko-KR');
                                      setManagerTargetInput(formatted);
                                    } else {
                                      setManagerTargetInput('');
                                    }
                                  } else {
                                    setManagerTargetInput('');
                                  }
                                }}
                                onFocus={(e) => {
                                  // 포커스를 받을 때 현재 값을 숫자만으로 표시 (편집하기 쉽게)
                                  if (totalManagerTarget > 0) {
                                    // 포맷팅 제거하여 숫자만 표시
                                    setManagerTargetInput(String(totalManagerTarget));
                                  } else {
                                    setManagerTargetInput('');
                                  }
                                  // 입력 필드 전체 선택
                                  setTimeout(() => e.target.select(), 0);
                                }}
                                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
                                placeholder="목표 금액을 입력하세요"
                              />
                            </div>
                            <div className="text-sm font-semibold text-purple-600">
                              누적: {formatAmount(totalManagerSales)}원
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="text-sm text-gray-600">
                              목표: {formatAmount(totalManagerTarget)}원
                            </div>
                            <div className="text-sm font-semibold text-purple-600 mt-1">
                              누적: {formatAmount(totalManagerSales)}원
                            </div>
                          </>
                        )}
                      </div>
                      <div className="text-right ml-4">
                        <div className="text-2xl font-bold text-gray-900">
                          {managerProgress.toFixed(0)}%
                        </div>
                      </div>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-4">
                      <div
                        className="bg-purple-500 h-4 rounded-full transition-all duration-300"
                        style={{
                          width: `${managerProgress}%`,
                        }}
                      ></div>
                    </div>
                  </>
                );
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
