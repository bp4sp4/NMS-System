"use client";

import { useState, useEffect } from "react";
import { getCommissionRules, getAllInstitutions } from "@/lib/commission";
import { CommissionRule } from "@/lib/commission";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import Header from "@/components/Navigation";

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
          <div className="text-center mb-8">
            <h1 className="text-4xl font-bold text-black mb-4">
            수당표 안내
            </h1>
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

          {/* 기관별 수당표 */}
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

          {/* 수당 계산기 */}
          <div className="mt-8 bg-gray-50 rounded-xl p-6">
            <h3 className="text-xl font-bold text-black mb-6 text-center">
              🧮 수당 계산기
            </h3>
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* 입력 섹션 */}
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-black mb-2">
                    기관 선택
                  </label>
                  <select
                    value={selectedInstitution === "전체" ? "" : selectedInstitution}
                    onChange={(e) => setSelectedInstitution(e.target.value || "전체")}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">기관을 선택하세요</option>
                    {institutions.map(institution => (
                      <option key={institution} value={institution}>
                        {institution}
                      </option>
                    ))}
                  </select>
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-black mb-2">
                    과목수
                  </label>
                  <select
                    id="subjectCount"
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    {Array.from({ length: 8 }, (_, i) => (
                      <option key={i + 1} value={i + 1}>
                        {i + 1}과목
                      </option>
                    ))}
                  </select>
                </div>
                
                <button
                  onClick={() => {
                    const institutionSelect = document.querySelector('select') as HTMLSelectElement;
                    const subjectSelect = document.getElementById('subjectCount') as HTMLSelectElement;
                    const resultDiv = document.getElementById('calculationResult');
                    
                    if (!institutionSelect.value || !subjectSelect.value) {
                      alert('기관과 과목수를 모두 선택해주세요.');
                      return;
                    }
                    
                    const institution = institutionSelect.value;
                    const subjects = parseInt(subjectSelect.value);
                    
                    // 해당 기관의 데이터 찾기
                    const institutionData = commissionData.find(data => data.institution === institution);
                    if (!institutionData) {
                      alert('선택한 기관의 데이터를 찾을 수 없습니다.');
                      return;
                    }
                    
                    // 가장 높은 금액의 규칙을 기본으로 사용 (어드민과 동일)
                    const baseRule = institutionData.rules[0];
                    const totalAmount = baseRule.sales_amount * subjects;
                    const commission = Math.floor(baseRule.applied_sales * subjects * (baseRule.commission_rate / 100));
                    
                    if (resultDiv) {
                      resultDiv.innerHTML = `
                        <div class="bg-white rounded-lg p-4 border border-gray-200">
                          <h4 class="font-semibold text-black mb-3">💰 계산 결과</h4>
                          <div class="space-y-2 text-sm">
                            <div class="flex justify-between">
                              <span class="text-gray-600">기관:</span>
                              <span class="font-medium text-black">${institution}</span>
                            </div>
                            <div class="flex justify-between">
                              <span class="text-gray-600">과목수:</span>
                              <span class="font-medium text-black">${subjects}과목</span>
                            </div>
                            <div class="flex justify-between">
                              <span class="text-gray-600">총 매출:</span>
                              <span class="font-medium text-black">${totalAmount.toLocaleString()}원</span>
                            </div>
                            <div class="flex justify-between">
                              <span class="text-gray-600">수당비율:</span>
                              <span class="font-medium text-black">${baseRule.commission_rate}%</span>
                            </div>
                            <hr class="border-gray-200">
                            <div class="flex justify-between">
                              <span class="text-gray-600 font-semibold">예상 수당:</span>
                              <span class="font-bold text-black bg-yellow-100 px-2 py-1 rounded text-lg">${commission.toLocaleString()}원</span>
                            </div>
                          </div>
                        </div>
                      `;
                    }
                  }}
                  className="w-full px-4 py-2 bg-gray-800 hover:bg-gray-900 text-white rounded-lg font-semibold transition-colors"
                >
                  수당 계산하기
                </button>
              </div>
              
              {/* 결과 섹션 */}
              <div>
                <div id="calculationResult" className="min-h-[200px] flex items-center justify-center text-gray-500">
                  계산 결과가 여기에 표시됩니다
                </div>
              </div>
            </div>
          </div>

          {/* 추가 정보 */}
          <div className="mt-8 bg-gray-50 rounded-xl p-6">
            <h3 className="text-lg font-semibold text-black mb-4">
              📋 수당 계산 방법
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm text-black">
              <div>
                <h4 className="font-semibold mb-2">💡 계산 공식</h4>
                <p>수당 = 적용매출 × 과목수 × 수당비율(%)</p>
                <p className="mt-2 text-xs opacity-75">
                  예: 서사평 3과목 → 600,000원 × 3과목 × 15% = 270,000원
                </p>
              </div>
              <div>
                <h4 className="font-semibold mb-2">⚠️ 주의사항</h4>
                <p>• 과목수는 최대 8과목까지 가능</p>
                <p>• 매출금액은 기본금액의 1~8배만 허용</p>
                <p>• 수당은 반올림 처리됩니다</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ThemeWrapper>
  );
}
