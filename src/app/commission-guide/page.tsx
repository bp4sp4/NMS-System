"use client";

import { useState, useEffect } from "react";
import { getCommissionRules, getAllInstitutions } from "@/lib/commission";
import { CommissionRule } from "@/lib/commission";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import Header from "@/components/Navigation";

// 대면 기관 목록
const FACE_TO_FACE_INSTITUTIONS = ["서사평대면", "이젠대면"];

interface InstitutionCommissionData {
  institution: string;
  rules: CommissionRule[];
}

export default function CommissionGuidePage() {
  const [commissionData, setCommissionData] = useState<InstitutionCommissionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedInstitution, setSelectedInstitution] = useState<string>("전체");
  const [institutions, setInstitutions] = useState<string[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<'ranking' | 'guide'>('ranking');
  const [institutionTypeFilter, setInstitutionTypeFilter] = useState<"전체" | "대면" | "비대면">("전체");

  useEffect(() => {
    loadCommissionData();
  }, []);

  const loadCommissionData = async () => {
    try {
      setLoading(true);
      
      // 수당 규칙과 기관 목록 가져오기
      const [rules, institutionList] = await Promise.all([
        getCommissionRules(),
        getAllInstitutions()
      ]);

      setInstitutions(institutionList);

      // 기관별로 데이터 그룹화
      const groupedData: { [key: string]: CommissionRule[] } = {};
      rules.forEach(rule => {
        if (!groupedData[rule.institution_name]) {
          groupedData[rule.institution_name] = [];
        }
        groupedData[rule.institution_name].push(rule);
      });

      // 각 기관의 실제 규칙들을 정렬하여 저장
      const processedData: InstitutionCommissionData[] = Object.entries(groupedData).map(([institution, institutionRules]) => {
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

  // 필터링된 데이터
  const filteredData = commissionData.filter(data => {
    const matchesInstitution = selectedInstitution === "전체" || data.institution === selectedInstitution;
    const matchesSearch = data.institution.toLowerCase().includes(searchTerm.toLowerCase());
    
    // 대면/비대면 필터 적용
    const isFaceToFace = FACE_TO_FACE_INSTITUTIONS.includes(data.institution);
    if (institutionTypeFilter === "대면" && !isFaceToFace) {
      return false;
    }
    if (institutionTypeFilter === "비대면" && isFaceToFace) {
      return false;
    }
    
    return matchesInstitution && matchesSearch;
  });

  // 수당 순위 계산 (1과목 기준)
  const calculateCommissionRanking = () => {
    const rankingData: Array<{
      institution: string;
      maxCommission: number;
      bestRule: CommissionRule;
    }> = [];

    commissionData.forEach(data => {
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

  if (loading) {
    return (
      <ThemeWrapper>
        <div className="min-h-screen bg-white dark:bg-gray-900 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-500 mx-auto"></div>
            <p className="mt-4 text-gray-600">수당표를 불러오는 중...</p>
          </div>
        </div>
      </ThemeWrapper>
    );
  }

  return (
    <ThemeWrapper>
      <div className="min-h-screen bg-white dark:bg-gray-900">
        <Header />
        
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* 헤더 */}
          <div className="mb-8">
            <h1 className="text-4xl font-bold text-black mb-4">
              수당표 안내
            </h1>
            
            {/* 탭 메뉴 */}
            <div className="flex  mb-6">
              <div className="border-b border-gray-200 w-full max-w-md">
                <nav className="flex space-x-8">
                  <button
                    onClick={() => setActiveTab('ranking')}
                    className={`py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                      activeTab === 'ranking'
                        ? 'border-blue-500 text-blue-600'
                        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    수당 순위
                  </button>
                  <button
                    onClick={() => setActiveTab('guide')}
                    className={`py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                      activeTab === 'guide'
                        ? 'border-blue-500 text-blue-600'
                        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    수당표 안내
                  </button>
                </nav>
              </div>
            </div>
          </div>

          {/* 필터 및 검색 */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-8">
            <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
              <div className="flex flex-col sm:flex-row gap-4 items-center">
                <div className="flex items-center space-x-2">
                  <label className="text-sm font-medium text-black">
                    기관 필터:
                  </label>
                  <select
                    value={selectedInstitution}
                    onChange={(e) => setSelectedInstitution(e.target.value)}
                    className="px-3 py-2 border border-gray-300 rounded-lg bg-white text-black focus:ring-2 focus:ring-gray-500 focus:border-gray-500"
                  >
                    <option value="전체">전체 기관</option>
                    {institutions.map(institution => (
                      <option key={institution} value={institution}>
                        {institution}
                      </option>
                    ))}
                  </select>
                </div>
                
                <div className="flex items-center space-x-2">
                  <label className="text-sm font-medium text-black">
                    유형:
                  </label>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setInstitutionTypeFilter("전체")}
                      className={`px-3 py-2 border rounded-lg text-sm font-medium transition-colors ${
                        institutionTypeFilter === "전체"
                          ? "bg-blue-500 text-white border-blue-500"
                          : "bg-white text-black border-gray-300 hover:bg-gray-50"
                      }`}
                    >
                      전체
                    </button>
                    <button
                      onClick={() => setInstitutionTypeFilter("대면")}
                      className={`px-3 py-2 border rounded-lg text-sm font-medium transition-colors ${
                        institutionTypeFilter === "대면"
                          ? "bg-blue-500 text-white border-blue-500"
                          : "bg-white text-black border-gray-300 hover:bg-gray-50"
                      }`}
                    >
                      대면
                    </button>
                    <button
                      onClick={() => setInstitutionTypeFilter("비대면")}
                      className={`px-3 py-2 border rounded-lg text-sm font-medium transition-colors ${
                        institutionTypeFilter === "비대면"
                          ? "bg-blue-500 text-white border-blue-500"
                          : "bg-white text-black border-gray-300 hover:bg-gray-50"
                      }`}
                    >
                      비대면
                    </button>
                  </div>
                </div>
                
                <div className="flex items-center space-x-2">
                  <label className="text-sm font-medium text-black">
                    검색:
                  </label>
                  <input
                    type="text"
                    placeholder="기관명으로 검색..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="px-3 py-2 border border-gray-300 rounded-lg bg-white text-black focus:ring-2 focus:ring-gray-500 focus:border-gray-500 w-48"
                  />
                </div>
              </div>
              
              <div className="text-sm text-gray-600">
                총 {filteredData.length}개 기관
              </div>
            </div>
          </div>

          {/* 탭별 콘텐츠 */}
          {activeTab === 'ranking' ? (
            /* 수당 순위 탭 */
            <div className="space-y-6">
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h2 className="text-2xl font-bold text-black mb-6 text-center">
                  1과목 기준 수당 순위
                </h2>
                <p className="text-gray-600 text-center mb-6">
                  각 기관에서 가장 높은 1과목 수당을 기준으로 순위를 매겼습니다.
                </p>
                
                {/* 순위 테이블 */}
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-4 text-center text-xs font-semibold text-black uppercase tracking-wider">
                          순위
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-semibold text-black uppercase tracking-wider">
                          기관명
                        </th>
                        <th className="px-6 py-4 text-center text-xs font-semibold text-black uppercase tracking-wider">
                          최고 수당
                        </th>
                        <th className="px-6 py-4 text-center text-xs font-semibold text-black uppercase tracking-wider">
                          매출금액
                        </th>
                        <th className="px-6 py-4 text-center text-xs font-semibold text-black uppercase tracking-wider">
                          적용매출
                        </th>
                        <th className="px-6 py-4 text-center text-xs font-semibold text-black uppercase tracking-wider">
                          수당비율
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {filteredRanking.map((item, index) => (
                        <tr key={item.institution} className="hover:bg-gray-50 transition-colors">
                          <td className="px-6 py-4 whitespace-nowrap text-center">
                            <div className="inline-flex items-center justify-center w-8 h-8 rounded-full text-sm font-bold bg-blue-100 text-blue-800">
                              {index + 1}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-black">
                            {item.institution}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-center">
                            <span className="text-lg font-bold text-black-600">
                              {item.maxCommission.toLocaleString()}원
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-black text-center">
                            {item.bestRule.sales_amount.toLocaleString()}원
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-black text-center">
                            {item.bestRule.applied_sales.toLocaleString()}원
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-black text-center">
                            {item.bestRule.commission_rate}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            /* 수당표 안내 탭 */
            <div className="space-y-8">
              {filteredData.map((data) => (
              <div key={data.institution} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                {/* 기관 헤더 */}
                <div className="bg-gray-800 px-6 py-4">
                  <h3 className="text-xl font-bold text-white flex items-center">
                    <div className="w-4 h-4 bg-white rounded-full mr-3"></div>
                    {data.institution} 수당표
                  </h3>
                </div>
                
                {/* 데스크톱 테이블 */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="px-6 py-4 text-left text-xs font-semibold text-black uppercase tracking-wider">
                          매출(1과목)
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-semibold text-black uppercase tracking-wider">
                          적용매출
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-semibold text-black uppercase tracking-wider">
                          수당비율
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-semibold text-black uppercase tracking-wider">
                          계산된 수당
                        </th>
                        <th className="px-6 py-4 text-center text-xs font-semibold text-black uppercase tracking-wider">
                          2과목 수당
                        </th>
                        <th className="px-6 py-4 text-center text-xs font-semibold text-black uppercase tracking-wider">
                          3과목 수당
                        </th>
                        <th className="px-6 py-4 text-center text-xs font-semibold text-black uppercase tracking-wider">
                          4과목 수당
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {data.rules.map((rule, index) => (
                        <tr key={rule.id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-black bg-gray-50">
                            {rule.sales_amount.toLocaleString()}원
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-black">
                            {rule.applied_sales.toLocaleString()}원
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-black">
                            {rule.commission_rate}%
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-black bg-yellow-100">
                            {Math.floor((rule.applied_sales * rule.commission_rate) / 100).toLocaleString()}원
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-black text-center">
                            {Math.floor((rule.applied_sales * 2 * rule.commission_rate) / 100).toLocaleString()}원
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-black text-center">
                            {Math.floor((rule.applied_sales * 3 * rule.commission_rate) / 100).toLocaleString()}원
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-black text-center">
                            {Math.floor((rule.applied_sales * 4 * rule.commission_rate) / 100).toLocaleString()}원
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                
                {/* 모바일 카드 */}
                <div className="lg:hidden p-4">
                  <div className="space-y-4">
                    {data.rules.map((rule, index) => (
                      <div key={rule.id} className="bg-gray-50 rounded-lg p-4">
                        <div className="flex items-center justify-between mb-3">
                          <span className="font-semibold text-black">
                            {rule.sales_amount.toLocaleString()}원
                          </span>
                          <span className="text-black">
                            {rule.commission_rate}%
                          </span>
                        </div>
                        <div className="space-y-2 text-sm">
                          <div className="flex justify-between">
                            <span className="text-gray-600">적용매출:</span>
                            <span className="font-semibold text-black">
                              {rule.applied_sales.toLocaleString()}원
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-600">1과목 수당:</span>
                            <span className="font-bold text-black bg-yellow-100 px-2 py-1 rounded">
                              {Math.floor((rule.applied_sales * rule.commission_rate) / 100).toLocaleString()}원
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 mt-3">
                            <div className="text-center p-2 bg-white rounded">
                              <div className="text-xs text-gray-600">2과목</div>
                              <div className="font-semibold text-black text-sm">
                                {Math.floor((rule.applied_sales * 2 * rule.commission_rate) / 100).toLocaleString()}원
                              </div>
                            </div>
                            <div className="text-center p-2 bg-white rounded">
                              <div className="text-xs text-gray-600">3과목</div>
                              <div className="font-semibold text-black text-sm">
                                {Math.floor((rule.applied_sales * 3 * rule.commission_rate) / 100).toLocaleString()}원
                              </div>
                            </div>
                            <div className="text-center p-2 bg-white rounded">
                              <div className="text-xs text-gray-600">4과목</div>
                              <div className="font-semibold text-black text-sm">
                                {Math.floor((rule.applied_sales * 4 * rule.commission_rate) / 100).toLocaleString()}원
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              ))}
            </div>
          )}
      
        </div>
      </div>
    </ThemeWrapper>
  );
}
