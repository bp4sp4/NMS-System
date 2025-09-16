"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import Header from "@/components/Navigation";
import styles from "./page.module.css";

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
  const [backgroundPulse, setBackgroundPulse] = useState<
    "up" | "down" | "new" | null
  >(null);
  const [animatingItems, setAnimatingItems] = useState<{
    [key: string]: "up" | "down" | "new" | null;
  }>({});
  const [lastUpdateTime, setLastUpdateTime] = useState<Date>(() => new Date());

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
        .map((item, index) => {
          const newRank = index + 1;
          const oldItem = previousData.find(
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

      setPreviousData(sortedIndividualData);
      setIndividualRankingData(sortedIndividualData);
      setBranchRankingData(sortedBranchData);

      // 데이터가 실제로 변경되었을 때만 시간 업데이트
      if (hasDataChanged || previousData.length === 0) {
        setLastUpdateTime(new Date());
      }
    } catch (error) {
      console.error("순위 데이터 가져오기 오류:", error);
    } finally {
      setIsUpdating(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchRankingData();

      // 실시간 연결 비활성화 - 폴링 모드만 사용
      console.log("폴링 모드로 설정됨");
      setRealtimeConnected(false);
      setConnectionStable(false);

      // 폴링 방식 (30분마다 체크)
      const pollingInterval = setInterval(() => {
        console.log("폴링으로 데이터 업데이트");
        fetchRankingData();
      }, 30 * 60 * 1000); // 30분 = 30 * 60 * 1000ms

      // 컴포넌트 언마운트 시 정리
      return () => {
        console.log("폴링 정리");
        clearInterval(pollingInterval);
        if (connectionDebounceTimer) {
          clearTimeout(connectionDebounceTimer);
        }
      };
    }
  }, [user]);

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
    <div className={styles.container}>
      <Header />

      <div className={styles.layout}>
        {/* 왼쪽 메인 콘텐츠 */}
        <div className={styles.mainContent}>
          {/* 헤더 */}
          <div className={styles.header}>
            <h1 className={styles.title}>
              랭킹 {new Date().getMonth() + 1}월 기준
            </h1>
            <p className={styles.subtitle}>
              실시간 순위 변동을 확인하세요
              <br />
              <span className={styles.updateTime}>
                마지막 업데이트:{" "}
                {lastUpdateTime.toLocaleString("ko-KR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                <span
                  className={`${styles.connectionStatus} ${styles.offline}`}
                >
                  {" "}
                  • 폴링 모드 (30분)
                </span>
              </span>
            </p>
          </div>

          {/* 토스 스타일 필터 섹션 */}
          <div className={styles.tossFilterSection}>
            {/* 하단 필터 옵션 */}
            <div className={styles.filterOptions}>
              {/* 년도/월 필터 */}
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
                  <option value="2025년">2025년</option>
                  <option value="2026년">2026년</option>
                  <option value="2027년">2027년</option>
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
                  <div className={styles.searchIcon}>🔍</div>
                </div>
                <button
                  className={styles.tossResetButton}
                  onClick={() =>
                    setIndividualFilters({
                      year: new Date().getFullYear().toString(),
                      branch: "전체 지점",
                      month: (new Date().getMonth() + 1).toString(),
                      team: "전체",
                      searchName: "",
                    })
                  }
                >
                  초기화
                </button>
              </div>
            </div>
          </div>

          {/* 랭킹 리스트 */}
          <div className={styles.rankingList}>
            <div className={styles.rankingHeader}>
              <div>순위</div>
              <div>담당자</div>
              <div>거래대금</div>
              <div>수수료</div>
              <div>고객수</div>
              <div>변동</div>
            </div>

            {filteredIndividualData.map((item, index) => {
              const rankChange = rankChanges[item.manager];
              const priceChange = priceChanges[item.manager];

              return (
                <div key={item.manager} className={styles.rankingItem}>
                  <div
                    className={`${styles.rankNumber} ${
                      item.rank <= 3 ? styles.top3 : ""
                    }`}
                  >
                    {item.rank}
                  </div>

                  <div className={styles.userInfo}>
                    <div className={styles.userDetails}>
                      <div className={styles.userName}>{item.manager}</div>
                      <div className={styles.userBranch}>
                        {item.branch} • {item.team}
                      </div>
                      {(rankChange || priceChange) && (
                        <div
                          className={`${styles.rankChange} ${
                            rankChange || priceChange
                          }`}
                        >
                          {rankChange === "up" || priceChange === "up"
                            ? "▲"
                            : rankChange === "down" || priceChange === "down"
                            ? "▼"
                            : rankChange === "new"
                            ? "NEW"
                            : ""}
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    className={`${styles.metricValue} ${
                      priceChange === "up"
                        ? styles.positive
                        : priceChange === "down"
                        ? styles.negative
                        : ""
                    }`}
                  >
                    {item.totalPaymentAmount.toLocaleString()}원
                  </div>

                  <div className={styles.metricValue}>
                    {item.totalCommission.toLocaleString()}원
                  </div>

                  <div className={styles.metricValue}>
                    {item.customerCount}명
                  </div>

                  <div className={styles.changeColumn}>
                    {item.rankChange && item.rankChange !== 0 && (
                      <div className={styles.rankChangeIndicator}>
                        <span
                          className={`${styles.changeText} ${
                            item.rankChange > 0
                              ? styles.positive
                              : styles.negative
                          }`}
                        >
                          {item.rankChange > 0 ? "▲" : "▼"}{" "}
                          {Math.abs(item.rankChange)}
                        </span>
                      </div>
                    )}
                    {item.amountChange && item.amountChange !== 0 && (
                      <div className={styles.amountChangeIndicator}>
                        <span
                          className={`${styles.changeText} ${
                            item.amountChange > 0
                              ? styles.positive
                              : styles.negative
                          }`}
                        >
                          {item.amountChange > 0 ? "↗" : "↘"}
                          {item.amountChange > 0 ? "+" : ""}
                          {item.amountChange.toLocaleString()}원
                        </span>
                      </div>
                    )}
                    {(!item.rankChange || item.rankChange === 0) &&
                      (!item.amountChange || item.amountChange === 0) && (
                        <div className={styles.noChange}>-</div>
                      )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 페이징 */}
          <div className={styles.pagination}>
            <button className={styles.paginationButton}>←</button>
            <button className={`${styles.paginationButton} ${styles.active}`}>
              1
            </button>
            <button className={styles.paginationButton}>2</button>
            <button className={styles.paginationButton}>3</button>
            <button className={styles.paginationButton}>4</button>
            <button className={styles.paginationButton}>5</button>
            <span>...</span>
            <button className={styles.paginationButton}>10</button>
            <button className={styles.paginationButton}>→</button>
          </div>
        </div>

        {/* 오른쪽 패널 - 지점순위 */}
        <div className={styles.rightPanel}>
          {/* 지점순위 */}
          <div className={styles.branchRanking}>
            <h2 className={styles.branchRankingTitle}>지점순위</h2>

            <div className={styles.branchList}>
              {filteredBranchData.map((item) => (
                <div key={item.branch} className={styles.branchItem}>
                  <div className={styles.branchInfo}>
                    <div className={styles.branchRank}>{item.rank}</div>
                    <div className={styles.branchName}>{item.branch}</div>
                  </div>
                  <div className={styles.branchValue}>
                    {item.totalPaymentAmount.toLocaleString()}원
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
