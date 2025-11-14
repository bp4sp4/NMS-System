"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";


interface DashboardStats {
  totalCustomers: number;
  contractCustomers: number;
  prospectCustomers: number;
  totalPaymentAmount: number;
  totalCommission: number;
  secondHalfSales: number; // 하반기 매출 합계
  branches: {
    [key: string]: {
      customers: number;
      paymentAmount: number;
      commission: number;
    };
  };
  monthlyStats: {
    [key: string]: {
      customers: number;
      paymentAmount: number;
    };
  };
}


export default function AdminDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStats>({
    totalCustomers: 0,
    contractCustomers: 0,
    prospectCustomers: 0,
    totalPaymentAmount: 0,
    totalCommission: 0,
    secondHalfSales: 0,
    branches: {},
    monthlyStats: {},
  });
  const [isLoading, setIsLoading] = useState(true);
  

  useEffect(() => {
    if (!user) {
      return;
    }
    if (user.is_admin || user.is_super_admin) {
      fetchDashboardStats();
    } else {
      setIsLoading(false);
    }
  }, [user]);


  const fetchDashboardStats = async () => {
    try {
      const { data, error } = await supabase.from("customers").select("*");

      if (error) {
        logger.error("대시보드 데이터 가져오기 오류:", error);
        return;
      }

      const customers = data || [];

      // 전체 통계 계산
      const totalCustomers = customers.length;
      const contractCustomers = customers.filter(
        (c) => c.customer_type === "계약고객"
      ).length;
      const prospectCustomers = customers.filter(
        (c) => c.customer_type === "가망고객"
      ).length;
      const totalPaymentAmount = customers.reduce(
        (sum, c) => sum + (c.payment_amount || 0),
        0
      );
      const totalCommission = customers.reduce(
        (sum, c) => sum + (c.commission || 0),
        0
      );

      // 하반기 매출 계산 - KPI 페이지와 동일한 방식으로 담당자별 매출 합계 계산
      const currentYear = new Date().getFullYear();
      let secondHalfSales = 0;
      
      try {
        // customers 테이블에서 하반기 매출 데이터 조회 (담당자별)
        const { data: salesData, error: salesError } = await supabase
          .from("customers")
          .select("manager, payment_amount, created_at")
          .eq("customer_type", "계약고객")
          .not("payment_amount", "is", null);
        
        if (salesError) {
          logger.error("매출 데이터 조회 오류:", salesError);
        }
        
        if (!salesError && salesData) {
          // 하반기(7-12월) 데이터 필터링
          const secondHalfData = salesData.filter((item) => {
            const createdDate = new Date(item.created_at);
            const month = createdDate.getMonth() + 1; // 1-12월
            return createdDate.getFullYear() === currentYear && month >= 7 && month <= 12;
          });
          
          // 담당자별 매출 합계 계산 (KPI 페이지와 동일한 방식)
          const managerSales: { [key: string]: number } = {};
          secondHalfData.forEach((item) => {
            const manager = item.manager || "미분류";
            managerSales[manager] = (managerSales[manager] || 0) + (item.payment_amount || 0);
          });
          
          // 전체 매출 = 담당자별 매출 합계
          secondHalfSales = Object.values(managerSales).reduce(
            (sum, amount) => sum + amount,
            0
          );
          
          logger.log(`하반기 매출 (담당자별 합계): ${secondHalfSales.toLocaleString()}원`);
          logger.log(`담당자별 매출:`, managerSales);
        }
      } catch (error) {
        logger.error("하반기 매출 계산 오류:", error);
      }

      // 지점별 통계
      const branches: {
        [key: string]: {
          customers: number;
          paymentAmount: number;
          commission: number;
        };
      } = {};
      customers.forEach((customer) => {
        const branch = customer.branch || "미분류";
        if (!branches[branch]) {
          branches[branch] = { customers: 0, paymentAmount: 0, commission: 0 };
        }
        branches[branch].customers++;
        branches[branch].paymentAmount += customer.payment_amount || 0;
        branches[branch].commission += customer.commission || 0;
      });

      // 월별 통계 (최근 6개월)
      const monthlyStats: {
        [key: string]: { customers: number; paymentAmount: number };
      } = {};
      const currentDate = new Date();
      for (let i = 0; i < 6; i++) {
        const date = new Date(
          currentDate.getFullYear(),
          currentDate.getMonth() - i,
          1
        );
        const monthKey = `${date.getFullYear()}-${String(
          date.getMonth() + 1
        ).padStart(2, "0")}`;
        monthlyStats[monthKey] = { customers: 0, paymentAmount: 0 };
      }

      customers.forEach((customer) => {
        if (customer.created_at) {
          const createdDate = new Date(customer.created_at);
          const monthKey = `${createdDate.getFullYear()}-${String(
            createdDate.getMonth() + 1
          ).padStart(2, "0")}`;
          if (monthlyStats[monthKey]) {
            monthlyStats[monthKey].customers++;
            monthlyStats[monthKey].paymentAmount +=
              customer.payment_amount || 0;
          }
        }
      });

      setStats({
        totalCustomers,
        contractCustomers,
        prospectCustomers,
        totalPaymentAmount,
        totalCommission,
        secondHalfSales,
        branches,
        monthlyStats,
      });
    } catch (error) {
      logger.error("대시보드 데이터 가져오기 오류:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const quickActions = [
    {
      title: "전체 고객 관리",
      description: "모든 지점의 고객 데이터 조회 및 관리",
      href: "/admin/customers",
      icon: "👥",
      color: "bg-blue-500 hover:bg-blue-600",
    },
    {
      title: "매출 분석",
      description: "매출 통계 및 분석 리포트",
      href: "/admin/sales",
      icon: "📈",
      color: "bg-green-500 hover:bg-green-600",
    },
    {
      title: "수당관리",
      description: "수당 관리",
      href: "/admin/commissions",
      icon: "🏢",
      color: "bg-purple-500 hover:bg-purple-600",
    },
    {
      title: "사용자 관리",
      description: "사용자 권한 및 계정 관리",
      href: "/admin/users",
      icon: "👤",
      color: "bg-orange-500 hover:bg-orange-600",
    },
  ];

  if (isLoading) {
    return (
      <div className="p-8">
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  const currentYear = new Date().getFullYear();

  return (
    <div className="p-8">
      <div className="max-w-7xl mx-auto">
        {/* 헤더 */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            관리자 대시보드
          </h1>
        </div>
        {/* 주요 통계 카드 */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center">
              <div className="ml-4">
                <div className="text-2xl font-bold text-gray-900">
                  {stats.totalCustomers}
                </div>
                <div className="text-sm text-gray-600">전체 고객</div>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center">
              <div className="ml-4">
                <div className="text-2xl font-bold text-gray-900">
                  {stats.totalPaymentAmount.toLocaleString()}
                </div>
                <div className="text-sm text-gray-600">총 결제금액</div>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center">
              <div className="ml-4">
                <div className="text-2xl font-bold text-gray-900">
                  {stats.secondHalfSales.toLocaleString()}원
                </div>
                <div className="text-sm text-gray-600">
                  하반기 매출 ({currentYear}년 7-12월)
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
          {/* 지점별 통계 */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              지점별 현황
            </h3>
            <div className="space-y-4">
              {Object.entries(stats.branches).map(([branch, data]) => (
                <div
                  key={branch}
                  className="flex items-center justify-between p-4 bg-gray-50 rounded-lg"
                >
                  <div>
                    <div className="font-medium text-gray-900">{branch}</div>
                    <div className="text-sm text-gray-600">
                      {data.customers}명
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-medium text-gray-900">
                      {data.paymentAmount.toLocaleString()}원
                    </div>
                    <div className="text-sm text-gray-600">
                      수수료: {data.commission.toLocaleString()}원
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 최근 6개월 통계 */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              최근 6개월 현황
            </h3>
            <div className="space-y-4">
              {Object.entries(stats.monthlyStats)
                .reverse()
                .map(([month, data]) => (
                  <div
                    key={month}
                    className="flex items-center justify-between p-4 bg-gray-50 rounded-lg"
                  >
                    <div>
                      <div className="font-medium text-gray-900">{month}</div>
                      <div className="text-sm text-gray-600">
                        {data.customers}명 등록
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-medium text-gray-900">
                        {data.paymentAmount.toLocaleString()}원
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>



      </div>
    </div>
  );
}
