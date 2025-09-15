"use client";

import { useAuth } from "@/components/AuthContext";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import Link from "next/link";

interface DashboardStats {
  totalCustomers: number;
  contractCustomers: number;
  prospectCustomers: number;
  totalPaymentAmount: number;
  totalCommission: number;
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
    branches: {},
    monthlyStats: {},
  });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (user && user.is_super_admin) {
      fetchDashboardStats();
    }
  }, [user]);

  const fetchDashboardStats = async () => {
    try {
      const { data, error } = await supabase.from("customers").select("*");

      if (error) {
        console.error("대시보드 데이터 가져오기 오류:", error);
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
        branches,
        monthlyStats,
      });
    } catch (error) {
      console.error("대시보드 데이터 가져오기 오류:", error);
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
      title: "지점 관리",
      description: "지점 및 팀 관리",
      href: "/admin/branches",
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

  return (
    <div className="p-8">
      <div className="max-w-7xl mx-auto">
        {/* 헤더 */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            관리자 대시보드
          </h1>
          <p className="text-gray-600">전체 시스템 현황을 한눈에 확인하세요.</p>
        </div>
        {/* 주요 통계 카드 */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6 mb-8">
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center">
              <div className="p-3 rounded-full bg-blue-100">
                <span className="text-2xl">👥</span>
              </div>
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
              <div className="p-3 rounded-full bg-green-100">
                <span className="text-2xl">✅</span>
              </div>
              <div className="ml-4">
                <div className="text-2xl font-bold text-gray-900">
                  {stats.contractCustomers}
                </div>
                <div className="text-sm text-gray-600">계약고객</div>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center">
              <div className="p-3 rounded-full bg-orange-100">
                <span className="text-2xl">👀</span>
              </div>
              <div className="ml-4">
                <div className="text-2xl font-bold text-gray-900">
                  {stats.prospectCustomers}
                </div>
                <div className="text-sm text-gray-600">가망고객</div>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center">
              <div className="p-3 rounded-full bg-purple-100">
                <span className="text-2xl">💰</span>
              </div>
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
              <div className="p-3 rounded-full bg-red-100">
                <span className="text-2xl">💸</span>
              </div>
              <div className="ml-4">
                <div className="text-2xl font-bold text-gray-900">
                  {stats.totalCommission.toLocaleString()}
                </div>
                <div className="text-sm text-gray-600">총 수수료</div>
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
