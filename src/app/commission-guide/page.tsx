"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { getCommissionRules, getAllInstitutions } from "@/lib/commission";
import { CommissionRule } from "@/lib/commission";
import Header from "@/components/Navigation";
import { useAuth } from "@/components/AuthContext";
import { useMaintenanceCheck } from "@/utils/maintenanceCheck";
import styles from "./page.module.css";

// 대면 기관 목록
const FACE_TO_FACE_INSTITUTIONS = ["서사평대면", "이젠대면"];

// 제외할 기관 목록
const EXCLUDED_INSTITUTIONS = ["드림원격", "드림한국어", "드림미용"];

interface InstitutionCommissionData {
  institution: string;
  rules: CommissionRule[];
}

export default function CommissionGuidePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const { MaintenanceGuard } = useMaintenanceCheck();
  const [commissionData, setCommissionData] = useState<InstitutionCommissionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedInstitution, setSelectedInstitution] = useState<string>("전체");
  const [institutions, setInstitutions] = useState<string[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<'ranking' | 'guide'>('ranking');
  const [institutionTypeFilter, setInstitutionTypeFilter] = useState<"전체" | "대면" | "비대면">("전체");

  // 어드민 권한 체크
  useEffect(() => {
    if (isLoading) {
      return;
    }

    if (!user) {
      router.push("/auth/login");
      return;
    }

    // 어드민 권한 확인
    const isAdmin = user.is_admin === true;
    const isSuperAdmin = user.is_super_admin === true;
    const hasAdminAccess = isAdmin || isSuperAdmin;

    if (!hasAdminAccess) {
      router.push("/");
      return;
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (user && (user.is_admin || user.is_super_admin)) {
      loadCommissionData();
    }
  }, [user]);

  const loadCommissionData = async () => {
    try {
      setLoading(true);
      
      // 수당 규칙과 기관 목록 가져오기
      const [rules, institutionList] = await Promise.all([
        getCommissionRules(),
        getAllInstitutions()
      ]);

      // 제외할 기관을 제외한 기관 목록
      const filteredInstitutions = institutionList.filter(
        inst => !EXCLUDED_INSTITUTIONS.includes(inst)
      );
      setInstitutions(filteredInstitutions);

      // 기관별로 데이터 그룹화
      const groupedData: { [key: string]: CommissionRule[] } = {};
      rules.forEach(rule => {
        if (!groupedData[rule.institution_name]) {
          groupedData[rule.institution_name] = [];
        }
        groupedData[rule.institution_name].push(rule);
      });

      // 각 기관의 실제 규칙들을 정렬하여 저장 (제외 기관 제외)
      const processedData: InstitutionCommissionData[] = Object.entries(groupedData)
        .filter(([institution]) => !EXCLUDED_INSTITUTIONS.includes(institution))
        .map(([institution, institutionRules]) => {
          // 매출금액 높은 순으로 정렬 (어드민과 동일)
          const sortedRules = institutionRules.sort((a, b) => b.sales_amount - a.sales_amount);

          return {
            institution,
            rules: sortedRules
          };
        });

      // 기관명 순으로 정렬
      processedData.sort((a, b) => a.institution.localeCompare(b.institution));

      setCommissionData(processedData);
    } catch (error) {
      console.error("수당 데이터 로드 오류:", error);
    } finally {
      setLoading(false);
    }
  };

  // 우선 표시할 기관 목록
  const priorityInstitutions = ["서사평", "올티칭", "이젠에듀", "해밀"];

  // 필터링된 데이터 (수당표 안내용)
  const filteredData = commissionData
    .filter(data => {
      // 제외할 기관 필터
      if (EXCLUDED_INSTITUTIONS.includes(data.institution)) {
        return false;
      }
      
      // 기관 필터 적용
      const matchesInstitution = selectedInstitution === "전체" || data.institution === selectedInstitution;
      // 검색 필터 적용
      const matchesSearch = data.institution.toLowerCase().includes(searchTerm.toLowerCase());
      
      return matchesInstitution && matchesSearch;
    })
    .sort((a, b) => {
      const aPriority = priorityInstitutions.indexOf(a.institution);
      const bPriority = priorityInstitutions.indexOf(b.institution);
      
      // 둘 다 우선순위 리스트에 있으면 순서대로
      if (aPriority !== -1 && bPriority !== -1) {
        return aPriority - bPriority;
      }
      // a만 우선순위에 있으면 앞으로
      if (aPriority !== -1) {
        return -1;
      }
      // b만 우선순위에 있으면 뒤로
      if (bPriority !== -1) {
        return 1;
      }
      // 둘 다 없으면 기존 순서 유지 (기관명 순)
      return a.institution.localeCompare(b.institution);
    });

  // 수당 순위 계산 (1과목 기준)
  const calculateCommissionRanking = () => {
    const rankingData: Array<{
      institution: string;
      maxCommission: number;
      bestRule: CommissionRule;
    }> = [];

    commissionData
      .filter(data => !EXCLUDED_INSTITUTIONS.includes(data.institution))
      .forEach(data => {
      // 각 기관에서 가장 높은 1과목 수당 찾기
      let maxCommission = 0;
      let bestRule = data.rules[0];

      data.rules.forEach(rule => {
        const commission = Math.floor((rule.applied_sales * rule.commission_rate) / 100);
        if (commission > maxCommission) {
          maxCommission = commission;
          bestRule = rule;
        }
      });

      rankingData.push({
        institution: data.institution,
        maxCommission,
        bestRule
      });
    });

    // 수당 높은 순으로 정렬
    return rankingData.sort((a, b) => b.maxCommission - a.maxCommission);
  };

  const commissionRanking = calculateCommissionRanking();

  // 필터링된 수당 순위
  const filteredRanking = commissionRanking.filter(item => {
    // 제외할 기관 필터 (이미 calculateCommissionRanking에서 필터링되었지만 안전을 위해)
    if (EXCLUDED_INSTITUTIONS.includes(item.institution)) {
      return false;
    }
    
    const matchesInstitution = selectedInstitution === "전체" || item.institution === selectedInstitution;
    const matchesSearch = item.institution.toLowerCase().includes(searchTerm.toLowerCase());
    
    // 대면/비대면 필터 적용
    const isFaceToFace = FACE_TO_FACE_INSTITUTIONS.includes(item.institution);
    if (institutionTypeFilter === "대면" && !isFaceToFace) {
      return false;
    }
    if (institutionTypeFilter === "비대면" && isFaceToFace) {
      return false;
    }
    
    return matchesInstitution && matchesSearch;
  });

  if (isLoading || loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loadingContainer}>
          <div className={styles.spinner}></div>
          <p className={styles.loadingText}>수당표를 불러오는 중...</p>
        </div>
      </div>
    );
  }

  // 어드민 권한 확인
  const isAdmin = user?.is_admin === true;
  const isSuperAdmin = user?.is_super_admin === true;
  const hasAdminAccess = isAdmin || isSuperAdmin;

  if (!user || !hasAdminAccess) {
    return null;
  }

  return (
    <MaintenanceGuard>
    <div className={styles.container}>
      <Header />

      <div className={styles.layout}>
        {/* 메인 콘텐츠 */}
        <div className={styles.mainContent}>
          {/* 헤더 */}
          <div className={styles.header}>
            <h1 className={styles.title}>수당표 안내</h1>
            <p className={styles.subtitle}>
              기관별 수당 정보를 확인하세요
            </p>
          </div>

          {/* 탭 메뉴 */}
          <div className={styles.tabsContainer}>
            <button
              onClick={() => setActiveTab('ranking')}
              className={`${styles.tab} ${activeTab === 'ranking' ? styles.tabActive : ''}`}
            >
              수당 순위
            </button>
            <button
              onClick={() => setActiveTab('guide')}
              className={`${styles.tab} ${activeTab === 'guide' ? styles.tabActive : ''}`}
            >
              수당표 안내
            </button>
          </div>

          {/* 필터 섹션 */}
          <div className={styles.filterSection}>
            <div className={styles.filterOptions}>
              {/* 검색 */}
              <div className={styles.searchInputWrapper}>
                <input
                  type="text"
                  className={styles.tossSearchInput}
                  placeholder="기관명 검색"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              {/* 기관 필터 */}
              <div className={styles.locationFilter}>
                <select
                  className={styles.tossSelect}
                  value={selectedInstitution}
                  onChange={(e) => setSelectedInstitution(e.target.value)}
                >
                  <option value="전체">전체 기관</option>
                  {institutions.map(institution => (
                    <option key={institution} value={institution}>
                      {institution}
                    </option>
                  ))}
                </select>
              </div>

              {/* 유형 필터 - 수당 순위 탭에서만 표시 */}
              {activeTab === 'ranking' ? (
                <div className={styles.typeFilter}>
                  <button
                    onClick={() => setInstitutionTypeFilter("전체")}
                    className={`${styles.typeButton} ${institutionTypeFilter === "전체" ? styles.typeButtonActive : ''}`}
                  >
                    전체
                  </button>
                  <button
                    onClick={() => setInstitutionTypeFilter("대면")}
                    className={`${styles.typeButton} ${institutionTypeFilter === "대면" ? styles.typeButtonActive : ''}`}
                  >
                    대면
                  </button>
                  <button
                    onClick={() => setInstitutionTypeFilter("비대면")}
                    className={`${styles.typeButton} ${institutionTypeFilter === "비대면" ? styles.typeButtonActive : ''}`}
                  >
                    비대면
                  </button>
                </div>
              ) : null}

              {/* 초기화 */}
              <div className={styles.searchFilter}>
                <button
                  className={styles.tossResetButton}
                  onClick={() => {
                    setSelectedInstitution("전체");
                    setSearchTerm("");
                    setInstitutionTypeFilter("전체");
                  }}
                >
                  초기화
                </button>
              </div>
            </div>
          </div>

          {/* 탭별 콘텐츠 */}
          {activeTab === 'ranking' ? (
            /* 수당 순위 탭 */
            <div className={styles.rankingList}>
              <div className={styles.rankingHeader}>
                <div className="text-center">순위</div>
                <div>기관명</div>
                <div className={styles.metricValue}>최고 수당</div>
                <div className={styles.metricValue}>매출금액</div>
                <div className={styles.metricValue}>적용매출</div>
                <div className={styles.metricValue}>수당비율</div>
              </div>

              {filteredRanking.map((item, index) => (
                <div key={item.institution} className={styles.rankingItem}>
                  <div className={styles.rankNumber}>
                    {index + 1}
                  </div>
                  <div className={styles.userInfo}>
                    <div className={styles.userDetails}>
                      <div className={styles.userName}>
                        {item.institution}
                      </div>
                    </div>
                  </div>
                  <div className={styles.metricValue} style={{ fontWeight: 700 }}>
                    {item.maxCommission.toLocaleString()}원
                  </div>
                  <div className={styles.metricValue}>
                    {item.bestRule.sales_amount.toLocaleString()}원
                  </div>
                  <div className={styles.metricValue}>
                    {item.bestRule.applied_sales.toLocaleString()}원
                  </div>
                  <div className={styles.metricValue}>
                    {item.bestRule.commission_rate}%
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* 수당표 안내 탭 */
            <div className={styles.guideContent}>
              {filteredData.map((data) => (
                <div key={data.institution} className={styles.institutionCard}>
                  {/* 기관 헤더 */}
                  <div className={styles.institutionHeader}>
                    <h3 className={styles.institutionTitle}>
                      {data.institution} 수당표
                    </h3>
                  </div>
                  
                  {/* 테이블 */}
                  <div className={styles.tableWrapper}>
                    <table className={styles.dataTable}>
                      <thead>
                        <tr>
                          <th>매출(1과목)</th>
                          <th>적용매출</th>
                          <th>수당비율</th>
                          <th>계산된 수당</th>
                          <th className="text-center">2과목 수당</th>
                          <th className="text-center">3과목 수당</th>
                          <th className="text-center">4과목 수당</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.rules.map((rule, index) => (
                          <tr key={rule.id}>
                            <td className={styles.salesAmount}>
                              {rule.sales_amount.toLocaleString()}원
                            </td>
                            <td>{rule.applied_sales.toLocaleString()}원</td>
                            <td>{rule.commission_rate}%</td>
                            <td className={styles.commissionAmount}>
                              {Math.floor((rule.applied_sales * rule.commission_rate) / 100).toLocaleString()}원
                            </td>
                            <td className="text-center">
                              {Math.floor((rule.applied_sales * 2 * rule.commission_rate) / 100).toLocaleString()}원
                            </td>
                            <td className="text-center">
                              {Math.floor((rule.applied_sales * 3 * rule.commission_rate) / 100).toLocaleString()}원
                            </td>
                            <td className="text-center">
                              {Math.floor((rule.applied_sales * 4 * rule.commission_rate) / 100).toLocaleString()}원
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
    </MaintenanceGuard>
  );
}
