"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Target, DollarSign, TrendingUp, Save, Edit3 } from "lucide-react";

interface KPIData {
  id?: string;
  type: "total" | "branch";
  name: string;
  target_amount: number; // 연간 목표 (기존 컬럼 재사용)
  yearly_target_amount?: number; // 연간 목표
  current_amount: number; // 현재 연간 매출
  yearly_current_amount?: number; // 현재 연간 매출
  year: number;
  month?: number;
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

  // 권한 확인
  useEffect(() => {
    if (!isLoading && (!user || (!user.is_admin && !user.is_super_admin))) {
      router.push("/");
    }
  }, [user, isLoading, router]);

  // 실제 매출 데이터 계산 (연간)
  const calculateActualSales = async (year: number) => {
    try {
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

      // 선택된 년도의 데이터 필터링 (연간 매출)
      const currentYearSales =
        salesData?.filter((item) => {
          const createdDate = new Date(item.created_at);
          return createdDate.getFullYear() === year;
        }) || [];

      // 연간 전체 매출 계산
      const yearlyTotalSales = currentYearSales.reduce(
        (sum, item) => sum + (item.payment_amount || 0),
        0
      );

      // 연간 지점별 매출 계산
      const yearlyBranchSales: { [key: string]: number } = {};
      currentYearSales.forEach((item) => {
        const branch = item.branch || "미분류";
        yearlyBranchSales[branch] =
          (yearlyBranchSales[branch] || 0) + (item.payment_amount || 0);
      });

      return {
        yearlyTotalSales,
        yearlyBranchSales,
      };
    } catch (error) {
      logger.error("매출 계산 오류:", error);
      return null;
    }
  };

  // KPI 데이터 로드
  const fetchKPIData = async () => {
    try {
      setLoading(true);

      // 실제 매출 데이터 계산
      const actualSales = await calculateActualSales(selectedYear);

      const { data, error } = await supabase
        .from("kpi_targets")
        .select("*")
        .eq("year", selectedYear)
        .order("type", { ascending: false }) // total이 먼저 오도록
        .order("name");

      if (error) {
        logger.error("KPI 데이터 조회 오류:", error);
        // 테이블이 없을 경우 기본 데이터 생성
        const defaultData = await getDefaultKPIData(actualSales);
        setKpiData(defaultData);
        return;
      }

      if (data && data.length > 0) {
        logger.log("KPI 데이터 로드됨:", data);
        // 실제 연간 매출 데이터로 current_amount 업데이트
        const updatedData = data.map((item) => {
          if (actualSales) {
            if (item.type === "total") {
              return {
                ...item,
                current_amount: actualSales.yearlyTotalSales,
                yearly_current_amount: actualSales.yearlyTotalSales,
              };
            } else if (item.type === "branch") {
              const yearlyBranchSales =
                actualSales.yearlyBranchSales[item.name] || 0;
              return {
                ...item,
                current_amount: yearlyBranchSales,
                yearly_current_amount: yearlyBranchSales,
              };
            }
          }
          return item;
        });
        logger.log("업데이트된 KPI 데이터:", updatedData);
        setKpiData(updatedData);
      } else {
        // 데이터가 없을 경우 기본 데이터 생성
        const defaultData = await getDefaultKPIData(actualSales);
        setKpiData(defaultData);
      }
    } catch (error) {
      logger.error("KPI 데이터 로드 오류:", error);
      const defaultData = await getDefaultKPIData(null);
      setKpiData(defaultData);
    } finally {
      setLoading(false);
    }
  };

  // 기본 KPI 데이터 생성
  const getDefaultKPIData = async (
    actualSales: {
      yearlyTotalSales: number;
      yearlyBranchSales: { [key: string]: number };
    } | null
  ): Promise<KPIData[]> => {
    // 실제 연간 매출이 없으면 0으로 설정
    const yearlyTotalSales = actualSales?.yearlyTotalSales || 0;
    const yearlyAioSales = actualSales?.yearlyBranchSales["AIO지점"] || 0;
    const yearlyWidmeSales = actualSales?.yearlyBranchSales["위드업지점"] || 0;

    return [
      {
        type: "total",
        name: "전체 매출",
        target_amount: 6000000000, // 연간 목표
        yearly_target_amount: 6000000000, // 연간 목표
        current_amount: yearlyTotalSales, // 연간 매출
        yearly_current_amount: yearlyTotalSales, // 연간 매출
        year: selectedYear,
      },
      {
        type: "branch",
        name: "AIO지점",
        target_amount: 1000000000, // 연간 목표 (10억원)
        yearly_target_amount: 1000000000, // 연간 목표 (10억원)
        current_amount: yearlyAioSales, // 연간 매출
        yearly_current_amount: yearlyAioSales, // 연간 매출
        year: selectedYear,
      },
      {
        type: "branch",
        name: "위드업지점",
        target_amount: 960000000, // 연간 목표
        yearly_target_amount: 960000000, // 연간 목표
        current_amount: yearlyWidmeSales, // 연간 매출
        yearly_current_amount: yearlyWidmeSales, // 연간 매출
        year: selectedYear,
      },
    ];
  };

  useEffect(() => {
    if (user && user.is_super_admin) {
      fetchKPIData();
    }
  }, [user, selectedYear]);

  // KPI 데이터 저장
  const saveKPIData = async () => {
    try {
      setSaving(true);

      // 선택된 연도의 기존 데이터만 삭제
      await supabase.from("kpi_targets").delete().eq("year", selectedYear);

      // 새 데이터 저장
      const { error } = await supabase.from("kpi_targets").insert(
        kpiData.map((item) => ({
          ...item,
          year: selectedYear,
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

  // 연간 목표 금액 변경
  const updateTargetAmount = (index: number, value: string) => {
    const amount = parseInt(value.replace(/[^0-9]/g, "")) || 0;
    setKpiData((prev) =>
      prev.map((item, i) =>
        i === index
          ? { ...item, target_amount: amount, yearly_target_amount: amount }
          : item
      )
    );
  };

  // 현재 금액은 CRM 데이터에서 자동 계산되므로 수동 변경 불가

  // 이전 연도 목표를 새 연도로 복사
  const copyToNewYear = async (targetYear: number) => {
    try {
      // 현재 선택된 연도의 데이터를 가져와서 새 연도로 복사
      const dataToCopy = kpiData.map((item) => ({
        type: item.type,
        name: item.name,
        target_amount: item.target_amount,
        yearly_target_amount: item.target_amount,
        current_amount: 0, // 새 연도이므로 매출은 0
        yearly_current_amount: 0,
        year: targetYear,
      }));

      // 새 연도에 데이터 삽입
      const { error } = await supabase.from("kpi_targets").insert(dataToCopy);

      if (error) {
        logger.error("연도 복사 오류:", error);
        alert("새 연도 생성에 실패했습니다.");
        return;
      }

      alert(`${targetYear}년 KPI 목표가 생성되었습니다.`);
      setSelectedYear(targetYear);
    } catch (error) {
      logger.error("연도 복사 오류:", error);
      alert("새 연도 생성 중 오류가 발생했습니다.");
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
              <div>
                <h1 className="text-3xl font-bold bg-gradient-to-r from-slate-800 to-slate-600 bg-clip-text text-transparent">
                  KPI 목표 관리
                </h1>
                <p className="text-slate-500 mt-1 text-sm font-medium">
                  매출 목표 및 KPI 설정을 관리합니다
                </p>
              </div>
            </div>

            {/* 연도 선택 */}
            <div className="flex items-center space-x-3  rounded-2xl px-4 py-3">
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
            </div>
          </div>

          {/* 두 번째 줄: 액션 버튼들 */}
          <div className="flex justify-end">
            <div className="flex items-center space-x-3">
              {!editing ? (
                <button
                  onClick={() => setEditing(true)}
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
            {/* 월간 목표 */}
            <div className="p-4 bg-blue-50 rounded-xl">
              <h4 className="text-sm font-semibold text-green-900 mb-3">
                연도의 목표 ({selectedYear}년)
              </h4>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    연 목표 금액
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
                    {selectedYear === new Date().getFullYear()
                      ? `${new Date().getMonth() + 1}월까지 누적`
                      : "연간"}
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
            <h3 className="text-lg font-semibold text-gray-900">지점별 매출</h3>
          </div>

          <div className="space-y-6">
            {kpiData.slice(1).map((item, index) => (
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
                  {/* 연간 목표 */}
                  <div className="bg-green-50 p-3 rounded-lg">
                    <div className="text-xs font-semibold text-green-900 mb-2">
                      연 목표 ({selectedYear}년)
                    </div>
                    <div className="grid grid-cols-2 gap-3 mb-2">
                      <div>
                        <div className="text-xs text-gray-600">목표</div>
                        {editing ? (
                          <input
                            type="text"
                            value={formatAmount(item.target_amount)}
                            onChange={(e) =>
                              updateTargetAmount(index + 1, e.target.value)
                            }
                            className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500"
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
            ))}
          </div>
        </div>
      </div>

      {/* 전체 진행률 요약 */}
      <div className="mt-6 bg-gradient-to-r from-green-50 to-emerald-50 rounded-xl border border-green-100 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-lg font-semibold text-gray-900">
              연간 목표 달성률
            </h4>
            <p className="text-sm text-gray-600 mt-1">
              {selectedYear}년{" "}
              {selectedYear === new Date().getFullYear()
                ? `1월 ~ ${new Date().getMonth() + 1}월 누적`
                : "연간 누적"}
            </p>
          </div>
          <div className="text-right">
            <div className="text-3xl font-bold text-green-600">
              {getProgressPercentage(
                kpiData[0]?.current_amount || 0,
                kpiData[0]?.target_amount || 0
              ).toFixed(0)}
              %
            </div>
            <div className="text-sm text-gray-500">연간 목표 대비 달성률</div>
          </div>
        </div>
      </div>
    </div>
  );
}
