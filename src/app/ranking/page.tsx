"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import Header from "@/components/Navigation";

interface RankingData {
  rank: number;
  branch: string;
  team: string;
  manager: string;
  managerAvatar?: string;
  totalPaymentAmount: number;
  totalCommission: number;
  customerCount: number;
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
  const [isUpdating, setIsUpdating] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [rankChanges, setRankChanges] = useState<{
    [key: string]: "up" | "down" | "same" | "new";
  }>({});
  const [priceChanges, setPriceChanges] = useState<{
    [key: string]: "up" | "down" | "same";
  }>({});
  const [previousData, setPreviousData] = useState<RankingData[]>([]);
  const [backgroundPulse, setBackgroundPulse] = useState<
    "up" | "down" | "new" | null
  >(null);
  const [animatingItems, setAnimatingItems] = useState<{
    [key: string]: "up" | "down" | "new" | null;
  }>({});

  // 테스트용 순위 변동 함수
  const testRankChange = () => {
    console.log("테스트 순위 변동 시작");
    const testChanges: { [key: string]: "up" | "down" | "same" | "new" } = {
      강해린: "up",
      윈터: "down",
      테스트2: "new",
    };
    const testAnimations: { [key: string]: "up" | "down" | "new" | null } = {
      강해린: "up",
      윈터: "down",
      테스트2: "new",
    };

    setRankChanges(testChanges);
    setAnimatingItems(testAnimations);
    setBackgroundPulse("new"); // 신규 등록 효과 테스트

    // 테스트 애니메이션은 5초 후 초기화
    setTimeout(() => {
      setRankChanges({});
      setAnimatingItems({});
      setBackgroundPulse(null);
    }, 5000);
  };

  const [individualFilters, setIndividualFilters] = useState<FilterState>({
    year: new Date().getFullYear().toString(),
    branch: "전체 지점",
    month: (new Date().getMonth() + 1).toString(),
    team: "전체",
    searchName: "",
  });

  const [branchFilters, setBranchFilters] = useState<FilterState>({
    year: new Date().getFullYear().toString(),
    branch: "전체 지점",
    month: (new Date().getMonth() + 1).toString(),
    team: "전체",
    searchName: "",
  });

  useEffect(() => {
    // isLoading이 false가 될 때까지 기다림
    if (isLoading) {
      return;
    }

    if (!user) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  // 순위 변동 감지 함수
  const detectRankChanges = (newData: RankingData[]) => {
    const changes: { [key: string]: "up" | "down" | "same" | "new" } = {};
    const animations: { [key: string]: "up" | "down" | "new" | null } = {};
    let hasUpChange = false;
    let hasDownChange = false;
    let hasNewEntry = false;

    console.log("순위 변동 감지 시작:", {
      newData: newData.length,
      previousData: previousData.length,
    });

    newData.forEach((newItem) => {
      const oldItem = previousData.find(
        (item) => item.manager === newItem.manager
      );

      if (!oldItem) {
        changes[newItem.manager] = "new";
        animations[newItem.manager] = "new";
        hasNewEntry = true;
        console.log(`${newItem.manager}: 신규 등록`);
      } else if (newItem.rank < oldItem.rank) {
        changes[newItem.manager] = "up";
        animations[newItem.manager] = "up";
        hasUpChange = true;
        console.log(
          `${newItem.manager}: 순위 상승 (${oldItem.rank} → ${newItem.rank})`
        );
      } else if (newItem.rank > oldItem.rank) {
        changes[newItem.manager] = "down";
        animations[newItem.manager] = "down";
        hasDownChange = true;
        console.log(
          `${newItem.manager}: 순위 하락 (${oldItem.rank} → ${newItem.rank})`
        );
      } else {
        changes[newItem.manager] = "same";
        animations[newItem.manager] = null;
      }
    });

    console.log("순위 변동 결과:", changes);
    setRankChanges(changes);
    setAnimatingItems(animations);

    // 바탕화면 펄스 효과 설정
    if (hasNewEntry) {
      setBackgroundPulse("new");
    } else if (hasUpChange) {
      setBackgroundPulse("up");
    } else if (hasDownChange) {
      setBackgroundPulse("down");
    }

    // 순위 변동이 있으면 30분 동안 유지
    if (hasUpChange || hasDownChange || hasNewEntry) {
      // 30분 후 초기화 (30 * 60 * 1000 = 1,800,000ms)
      setTimeout(() => {
        setRankChanges({});
        setAnimatingItems({});
        setBackgroundPulse(null);
      }, 30 * 60 * 1000);
    } else {
      // 순위 변동이 없을 때만 3초 후 초기화
      setTimeout(() => {
        setRankChanges({});
        setAnimatingItems({});
        setBackgroundPulse(null);
      }, 3000);
    }
  };

  // 가격 변동 감지 함수
  const detectPriceChanges = (newData: RankingData[]) => {
    const changes: { [key: string]: "up" | "down" | "same" } = {};
    let hasPriceChange = false;

    newData.forEach((newItem) => {
      const oldItem = previousData.find(
        (item) => item.manager === newItem.manager
      );

      if (oldItem) {
        if (newItem.totalPaymentAmount > oldItem.totalPaymentAmount) {
          changes[newItem.manager] = "up";
          hasPriceChange = true;
        } else if (newItem.totalPaymentAmount < oldItem.totalPaymentAmount) {
          changes[newItem.manager] = "down";
          hasPriceChange = true;
        } else {
          changes[newItem.manager] = "same";
        }
      }
    });

    setPriceChanges(changes);

    // 가격 변동이 있을 때 배경 펄스 효과
    if (hasPriceChange) {
      setBackgroundPulse("up");
    }

    // 가격 변동이 있으면 30분 동안 유지
    if (hasPriceChange) {
      // 30분 후 초기화 (30 * 60 * 1000 = 1,800,000ms)
      setTimeout(() => {
        setPriceChanges({});
        setBackgroundPulse(null);
      }, 30 * 60 * 1000);
    } else {
      // 가격 변동이 없을 때만 3초 후 초기화
      setTimeout(() => {
        setPriceChanges({});
        setBackgroundPulse(null);
      }, 3000);
    }
  };

  // CRM 데이터에서 순위 계산
  const fetchRankingData = async () => {
    setIsUpdating(true);
    try {
      const { data, error } = await supabase
        .from("customers")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        console.error("순위 데이터 가져오기 오류:", error);
        return;
      }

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
        console.error("사용자 정보 가져오기 오류:", usersError);
      }

      // 사용자 ID 목록 추출
      const userIds = usersData?.map((user) => user.id) || [];

      // user_profiles 테이블에서 아바타 정보 가져오기
      const { data: profilesData, error: profilesError } = await supabase
        .from("user_profiles")
        .select("user_id, avatar")
        .in("user_id", userIds);

      if (profilesError) {
        console.error("사용자 아바타 정보 가져오기 오류:", profilesError);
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
        .map((item, index) => ({
          rank: index + 1,
          ...item,
          managerAvatar: avatarMap.get(item.manager),
        }));

      // 순위 계산 결과 로그
      console.log(
        "순위 계산 결과:",
        sortedIndividualData.map((item) => ({
          manager: item.manager,
          rank: item.rank,
          totalPaymentAmount: item.totalPaymentAmount,
        }))
      );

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

      // 순위 변동 감지
      if (previousData.length > 0) {
        console.log(
          "이전 데이터:",
          previousData.map((item) => ({
            manager: item.manager,
            rank: item.rank,
            amount: item.totalPaymentAmount,
          }))
        );
        console.log(
          "새 데이터:",
          sortedIndividualData.map((item) => ({
            manager: item.manager,
            rank: item.rank,
            amount: item.totalPaymentAmount,
          }))
        );
        detectRankChanges(sortedIndividualData);
        detectPriceChanges(sortedIndividualData);
      }

      setPreviousData(sortedIndividualData);
      setIndividualRankingData(sortedIndividualData);
      setBranchRankingData(sortedBranchData);
    } catch (error) {
      console.error("순위 데이터 가져오기 오류:", error);
    } finally {
      setIsUpdating(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchRankingData();

      // 실시간 구독 설정
      const subscription = supabase
        .channel("customers_changes")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "customers",
          },
          (payload) => {
            console.log("고객 데이터 변경 감지:", payload);
            // 데이터 변경 시 순위 다시 계산
            fetchRankingData();
          }
        )
        .subscribe((status) => {
          console.log("Realtime 연결 상태:", status);
          if (status === "SUBSCRIBED") {
            console.log("실시간 연결 성공!");
            setRealtimeConnected(true);
          } else if (status === "CHANNEL_ERROR") {
            console.error("실시간 연결 오류");
            setRealtimeConnected(false);
          }
        });

      // 폴링 방식 백업 (30초마다 체크)
      const pollingInterval = setInterval(() => {
        if (!realtimeConnected) {
          console.log("폴링으로 데이터 업데이트");
          fetchRankingData();
        }
      }, 30000);

      // 컴포넌트 언마운트 시 구독 해제
      return () => {
        console.log("실시간 구독 해제");
        subscription.unsubscribe();
        clearInterval(pollingInterval);
      };
    }
  }, [user, realtimeConnected]);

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

  if (!user) {
    return null;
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
    <div className={getBackgroundClass()}>
      <Header />

      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* 헤더 섹션 */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 mb-2">
                순위
                <span className="text-sm font-normal text-gray-500 ml-3">
                  2025년 9월 16일{" "}
                  {new Date().toLocaleTimeString("ko-KR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  기준
                </span>
              </h1>
              <p className="text-gray-600">
                개인별 및 지점별 실적 순위를 확인하세요
              </p>
            </div>
            <div className="flex items-center space-x-2">
              {isUpdating ? (
                <div className="flex items-center text-blue-600">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600 mr-2"></div>
                  <span className="text-sm font-medium">
                    실시간 업데이트 중...
                  </span>
                </div>
              ) : realtimeConnected ? (
                <div className="flex items-center text-green-600">
                  <div className="w-2 h-2 bg-green-500 rounded-full mr-2 animate-pulse"></div>
                  <span className="text-sm font-medium">실시간 연결됨</span>
                </div>
              ) : (
                <div className="flex items-center text-orange-600">
                  <div className="w-2 h-2 bg-orange-500 rounded-full mr-2"></div>
                  <span className="text-sm font-medium">폴링 모드 (30초)</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* 개인 순위 */}
          <div className="bg-white rounded-2xl border border-gray-100 p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-semibold text-gray-900">개인 순위</h2>
              <div className="flex items-center space-x-2">
                <button
                  onClick={testRankChange}
                  className="bg-purple-500 text-white px-3 py-1 rounded text-xs hover:bg-purple-600 transition-colors"
                >
                  테스트 애니메이션
                </button>
                <select
                  className="bg-gray-50 border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
                  value={individualFilters.year}
                  onChange={(e) =>
                    setIndividualFilters({
                      ...individualFilters,
                      year: e.target.value,
                    })
                  }
                >
                  <option value="2024">2024</option>
                  <option value="2025">2025</option>
                  <option value="2026">2026</option>
                </select>

                <select
                  className="bg-gray-50 border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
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
            </div>

            {/* 검색 및 필터 */}
            <div className="mb-6 flex flex-wrap gap-3">
              <select
                className="bg-gray-50 border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
                value={individualFilters.branch}
                onChange={(e) =>
                  setIndividualFilters({
                    ...individualFilters,
                    branch: e.target.value,
                  })
                }
              >
                <option value="전체 지점">전체 지점</option>
                <option value="AIO">AIO</option>
                <option value="위드업">위드업</option>
              </select>

              <select
                className="bg-gray-50 border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
                value={individualFilters.team}
                onChange={(e) =>
                  setIndividualFilters({
                    ...individualFilters,
                    team: e.target.value,
                  })
                }
              >
                <option value="전체">전체</option>
                <option value="1팀">1팀</option>
                <option value="2팀">2팀</option>
                <option value="3팀">3팀</option>
                <option value="4팀">4팀</option>
              </select>

              <input
                type="text"
                placeholder="담당자명 검색"
                className="bg-gray-50 border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all flex-1 min-w-0"
                value={individualFilters.searchName}
                onChange={(e) =>
                  setIndividualFilters({
                    ...individualFilters,
                    searchName: e.target.value,
                  })
                }
              />
            </div>

            {/* 개인 순위 리스트 */}
            <div className="space-y-3">
              {filteredIndividualData.map((item, index) => {
                const rankChange = rankChanges[item.manager];
                const priceChange = priceChanges[item.manager];
                const animation = animatingItems[item.manager];

                const getAnimationClass = () => {
                  // 가격 변동이 있으면 가격 변동 우선
                  if (priceChange && priceChange !== "same") {
                    switch (priceChange) {
                      case "up":
                        return "bg-green-100 border-4 border-green-400 shadow-xl";
                      case "down":
                        return "bg-red-100 border-4 border-red-400 shadow-xl";
                      default:
                        return "bg-gray-50 hover:bg-gray-100";
                    }
                  }

                  // 순위 변동이 있으면 순위 변동 적용
                  if (rankChange && rankChange !== "same") {
                    switch (rankChange) {
                      case "up":
                        return "bg-green-100 border-4 border-green-400 shadow-xl";
                      case "down":
                        return "bg-red-100 border-4 border-red-400 shadow-xl";
                      case "new":
                        return "bg-blue-100 border-4 border-blue-400 shadow-xl";
                      default:
                        return "bg-gray-50 hover:bg-gray-100";
                    }
                  }

                  return "bg-gray-50 hover:bg-gray-100";
                };

                // 디버깅용 로그
                if (rankChange && rankChange !== "same") {
                  console.log(
                    `${item.manager} 순위 변동:`,
                    rankChange,
                    getAnimationClass()
                  );
                }

                const getSlideAnimation = () => {
                  if (animation === "up") {
                    return "animate-slide-up";
                  } else if (animation === "down") {
                    return "animate-slide-down";
                  } else if (animation === "new") {
                    return "animate-fade-in-scale";
                  }
                  return "";
                };

                const getChangeIcon = () => {
                  // 가격 변동이 있으면 가격 변동 아이콘 우선
                  if (priceChange && priceChange !== "same") {
                    switch (priceChange) {
                      case "up":
                        return "▲";
                      case "down":
                        return "▼";
                      default:
                        return "";
                    }
                  }

                  // 순위 변동이 있으면 순위 변동 아이콘 적용
                  if (rankChange) {
                    switch (rankChange) {
                      case "up":
                        return "▲";
                      case "down":
                        return "▼";
                      case "new":
                        return "NEW";
                      default:
                        return "";
                    }
                  }

                  return "";
                };

                return (
                  <div
                    key={item.manager}
                    className={`flex items-center justify-between p-4 rounded-xl ${getAnimationClass()} ${getSlideAnimation()}`}
                  >
                    <div className="flex items-center space-x-4">
                      <div className="flex items-center justify-center w-8 h-8 rounded-full text-sm font-semibold text-white">
                        {item.rank === 1 ? (
                          <div
                            className={`w-8 h-8 bg-gradient-to-r from-yellow-500 to-yellow-600 rounded-lg flex items-center justify-center transition-all duration-500 ease-in-out ${
                              rankChange === "up" || priceChange === "up"
                                ? "scale-105 shadow-lg"
                                : ""
                            }`}
                          >
                            <span className="text-white font-bold text-sm">
                              1
                            </span>
                          </div>
                        ) : item.rank === 2 ? (
                          <div
                            className={`w-8 h-8 bg-gradient-to-r from-gray-500 to-gray-600 rounded-lg flex items-center justify-center transition-all duration-500 ease-in-out ${
                              rankChange === "up" || priceChange === "up"
                                ? "scale-105 shadow-lg"
                                : ""
                            }`}
                          >
                            <span className="text-white font-bold text-sm">
                              2
                            </span>
                          </div>
                        ) : item.rank === 3 ? (
                          <div
                            className={`w-8 h-8 bg-gradient-to-r from-orange-500 to-orange-600 rounded-lg flex items-center justify-center transition-all duration-500 ease-in-out ${
                              rankChange === "up" || priceChange === "up"
                                ? "scale-105 shadow-lg"
                                : ""
                            }`}
                          >
                            <span className="text-white font-bold text-sm">
                              3
                            </span>
                          </div>
                        ) : (
                          <div
                            className={`w-8 h-8 bg-gradient-to-r from-slate-500 to-slate-600 rounded-lg flex items-center justify-center transition-all duration-500 ease-in-out ${
                              rankChange === "up" || priceChange === "up"
                                ? "scale-105 shadow-lg"
                                : ""
                            }`}
                          >
                            <span className="text-white font-bold text-sm">
                              {item.rank}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center space-x-3">
                        <div>
                          <div className="font-medium text-gray-900 flex items-center space-x-2">
                            <span>{item.manager}</span>
                            {(rankChange || priceChange) && (
                              <span
                                className={`text-lg transition-all duration-500 ease-in-out ${
                                  rankChange === "up" || priceChange === "up"
                                    ? "text-green-500 transform translate-y-[-2px]"
                                    : rankChange === "down" ||
                                      priceChange === "down"
                                    ? "text-red-500 transform translate-y-[2px]"
                                    : "text-blue-500 transform scale-110"
                                }`}
                              >
                                {getChangeIcon()}
                              </span>
                            )}
                          </div>
                          <div className="text-sm text-gray-500">
                            {item.branch} • {item.team}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div
                        className={`font-bold text-lg transition-all duration-500 ease-in-out ${
                          rankChange === "up" || priceChange === "up"
                            ? "text-green-600 transform translate-y-[-1px]"
                            : rankChange === "down" || priceChange === "down"
                            ? "text-red-600 transform translate-y-[1px]"
                            : "text-gray-900"
                        }`}
                      >
                        {item.totalPaymentAmount.toLocaleString()}원
                      </div>
                      {(rankChange || priceChange) && (
                        <div
                          className={`text-xs font-medium ${
                            rankChange === "up" || priceChange === "up"
                              ? "text-green-500"
                              : rankChange === "down" || priceChange === "down"
                              ? "text-red-500"
                              : "text-blue-500"
                          }`}
                        >
                          {priceChange && priceChange !== "same"
                            ? priceChange === "up"
                              ? "▲ 증가"
                              : "▼ 감소"
                            : rankChange === "up"
                            ? "▲ 상승"
                            : rankChange === "down"
                            ? "▼ 하락"
                            : rankChange === "new"
                            ? "NEW"
                            : ""}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 지점 순위 */}
          <div className="bg-white rounded-2xl border border-gray-100 p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-semibold text-gray-900">지점 순위</h2>
              <div className="flex items-center space-x-2">
                <select
                  className="bg-gray-50 border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
                  value={branchFilters.year}
                  onChange={(e) =>
                    setBranchFilters({
                      ...branchFilters,
                      year: e.target.value,
                    })
                  }
                >
                  <option value="2024">2024</option>
                  <option value="2025">2025</option>
                  <option value="2026">2026</option>
                </select>

                <select
                  className="bg-gray-50 border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
                  value={branchFilters.month}
                  onChange={(e) =>
                    setBranchFilters({
                      ...branchFilters,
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
            </div>

            {/* 검색 및 필터 */}
            <div className="mb-6 flex flex-wrap gap-3">
              <select
                className="bg-gray-50 border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
                value={branchFilters.branch}
                onChange={(e) =>
                  setBranchFilters({
                    ...branchFilters,
                    branch: e.target.value,
                  })
                }
              >
                <option value="전체 지점">전체 지점</option>
                <option value="AIO">AIO</option>
                <option value="위드업">위드업</option>
              </select>

              <input
                type="text"
                placeholder="지점명 검색"
                className="bg-gray-50 border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all flex-1 min-w-0"
                value={branchFilters.searchName}
                onChange={(e) =>
                  setBranchFilters({
                    ...branchFilters,
                    searchName: e.target.value,
                  })
                }
              />
            </div>

            {/* 지점 순위 리스트 */}
            <div className="space-y-3">
              {filteredBranchData.map((item) => (
                <div
                  key={item.branch}
                  className="flex items-center justify-between p-4 bg-gray-50 rounded-xl hover:bg-gray-100 transition-colors"
                >
                  <div className="flex items-center space-x-4">
                    <div className="flex items-center justify-center w-8 h-8 rounded-full text-sm font-semibold text-white">
                      {item.rank === 1 ? (
                        <div className="w-8 h-8 bg-gradient-to-r from-yellow-500 to-yellow-600 rounded-lg flex items-center justify-center">
                          <span className="text-white font-bold text-sm">
                            1
                          </span>
                        </div>
                      ) : item.rank === 2 ? (
                        <div className="w-8 h-8 bg-gradient-to-r from-gray-500 to-gray-600 rounded-lg flex items-center justify-center">
                          <span className="text-white font-bold text-sm">
                            2
                          </span>
                        </div>
                      ) : item.rank === 3 ? (
                        <div className="w-8 h-8 bg-gradient-to-r from-orange-500 to-orange-600 rounded-lg flex items-center justify-center">
                          <span className="text-white font-bold text-sm">
                            3
                          </span>
                        </div>
                      ) : (
                        <div className="w-8 h-8 bg-gradient-to-r from-slate-500 to-slate-600 rounded-lg flex items-center justify-center">
                          <span className="text-white font-bold text-sm">
                            {item.rank}
                          </span>
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="font-medium text-gray-900">
                        {item.branch}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-lg text-gray-900">
                      {item.totalPaymentAmount.toLocaleString()}원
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
