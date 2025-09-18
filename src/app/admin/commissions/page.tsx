"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import {
  getCommissionRules,
  getCommissionStatistics,
  upsertCommissionRule,
  deleteCommissionRule,
  type CommissionRule,
  getAllCourseTypes,
  COURSE_TYPES,
} from "@/lib/commission";
import {
  Plus,
  Edit,
  Trash2,
  Save,
  X,
  Calculator,
  TrendingUp,
  Building2,
} from "lucide-react";

export default function AdminCommissionsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [rules, setRules] = useState<CommissionRule[]>([]);
  const [statistics, setStatistics] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingRule, setEditingRule] = useState<CommissionRule | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [courseTypes] = useState(getAllCourseTypes());
  const [selectedInstitution, setSelectedInstitution] =
    useState<string>("전체");
  const [selectedCourseType, setSelectedCourseType] = useState<string>("전체");

  // 인증 확인
  useEffect(() => {
    if (isLoading) return;
    if (!user || !user.is_admin) {
      router.replace("/");
      return;
    }
  }, [user, isLoading, router]);

  // 데이터 로드
  useEffect(() => {
    if (!user || !user.is_admin) return;

    const loadData = async () => {
      setLoading(true);
      try {
        const [rulesData, statsData] = await Promise.all([
          getCommissionRules(),
          getCommissionStatistics(),
        ]);
        setRules(rulesData);
        setStatistics(statsData);
      } catch (error) {
        console.error("데이터 로드 오류:", error);
        setMessage({
          type: "error",
          text: "데이터를 불러오는 중 오류가 발생했습니다.",
        });
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [user]);

  // 메시지 자동 제거
  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => setMessage(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [message]);

  // 새 규칙 추가
  const handleAddNew = () => {
    setIsAddingNew(true);
    setEditingRule({
      id: "",
      institution_name: "해밀",
      course_type: COURSE_TYPES.GENERAL,
      sales_amount: 150000,
      applied_sales: 126000,
      commission_rate: 43.0,
      is_active: true,
    });
  };

  // 특정 기관에 규칙 추가
  const handleAddForInstitution = (institution: string) => {
    setIsAddingNew(true);
    setEditingRule({
      id: "",
      institution_name: institution,
      course_type: COURSE_TYPES.GENERAL,
      sales_amount: 150000,
      applied_sales: 126000,
      commission_rate: 43.0,
      is_active: true,
    });
  };

  // 규칙 편집
  const handleEdit = (rule: CommissionRule) => {
    setEditingRule({ ...rule });
    setIsAddingNew(false);
  };

  // 규칙 저장
  const handleSave = async () => {
    if (!editingRule) return;

    try {
      const result = await upsertCommissionRule(editingRule);
      if (result.success) {
        setMessage({
          type: "success",
          text: isAddingNew
            ? "새 규칙이 추가되었습니다."
            : "규칙이 수정되었습니다.",
        });
        setEditingRule(null);
        setIsAddingNew(false);
        // 데이터 새로고침
        const updatedRules = await getCommissionRules();
        setRules(updatedRules);
      } else {
        setMessage({
          type: "error",
          text: result.error || "저장 중 오류가 발생했습니다.",
        });
      }
    } catch (error) {
      setMessage({
        type: "error",
        text: "저장 중 오류가 발생했습니다.",
      });
    }
  };

  // 규칙 삭제
  const handleDelete = async (ruleId: string) => {
    if (!confirm("정말로 이 규칙을 삭제하시겠습니까?")) return;

    try {
      const result = await deleteCommissionRule(ruleId);
      if (result.success) {
        setMessage({
          type: "success",
          text: "규칙이 삭제되었습니다.",
        });
        // 데이터 새로고침
        const updatedRules = await getCommissionRules();
        setRules(updatedRules);
      } else {
        setMessage({
          type: "error",
          text: result.error || "삭제 중 오류가 발생했습니다.",
        });
      }
    } catch (error) {
      setMessage({
        type: "error",
        text: "삭제 중 오류가 발생했습니다.",
      });
    }
  };

  // 필터링된 규칙들
  const filteredRules = rules.filter((rule) => {
    const institutionMatch =
      selectedInstitution === "전체" ||
      rule.institution_name === selectedInstitution;
    const courseTypeMatch =
      selectedCourseType === "전체" || rule.course_type === selectedCourseType;
    return institutionMatch && courseTypeMatch;
  });

  // 디버깅용 로그
  console.log("필터 상태:", { selectedInstitution, selectedCourseType });
  console.log("전체 규칙 수:", rules.length);
  console.log("필터링된 규칙 수:", filteredRules.length);
  console.log(
    "필터링된 규칙들:",
    filteredRules.map((r) => ({
      institution: r.institution_name,
      courseType: r.course_type,
    }))
  );

  // 기관 목록 (필터링용)
  const institutions = [
    ...new Set(rules.map((rule) => rule.institution_name)),
  ].sort();

  // 기관별로 그룹화 (필터링된 데이터)
  const groupedRules = filteredRules.reduce((acc, rule) => {
    if (!acc[rule.institution_name]) {
      acc[rule.institution_name] = [];
    }
    acc[rule.institution_name].push(rule);
    return acc;
  }, {} as Record<string, CommissionRule[]>);

  // 빈 배열인 기관 제거
  Object.keys(groupedRules).forEach((key) => {
    if (groupedRules[key].length === 0) {
      delete groupedRules[key];
    }
  });

  // 디버깅용 로그 - 그룹화된 결과
  console.log("그룹화된 기관들:", Object.keys(groupedRules));
  console.log("그룹화된 상세:", groupedRules);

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

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-6 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">수당 관리</h1>
          <p className="text-gray-600">학점은행제 파트 수당 기준 관리</p>
        </div>

        {/* 메시지 표시 */}
        {message && (
          <div
            className={`mb-6 px-4 py-3 rounded-lg ${
              message.type === "success"
                ? "bg-green-100 text-green-800 border border-green-200"
                : "bg-red-100 text-red-800 border border-red-200"
            }`}
          >
            {message.text}
          </div>
        )}

        {/* 통계 요약 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
            <div className="flex items-center space-x-3">
              <div className="p-2 bg-blue-100 rounded-lg">
                <Building2 className="w-6 h-6 text-blue-600" />
              </div>
              <div>
                <p className="text-sm text-gray-600">등록된 기관</p>
                <p className="text-2xl font-bold text-gray-900">
                  {Object.keys(groupedRules).length}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
            <div className="flex items-center space-x-3">
              <div className="p-2 bg-green-100 rounded-lg">
                <Calculator className="w-6 h-6 text-green-600" />
              </div>
              <div>
                <p className="text-sm text-gray-600">총 규칙 수</p>
                <p className="text-2xl font-bold text-gray-900">
                  {rules.length}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
            <div className="flex items-center space-x-3">
              <div className="p-2 bg-purple-100 rounded-lg">
                <TrendingUp className="w-6 h-6 text-purple-600" />
              </div>
              <div>
                <p className="text-sm text-gray-600">이번 달 계산</p>
                <p className="text-2xl font-bold text-gray-900">
                  {statistics.reduce(
                    (sum, stat) => sum + stat.calculation_count,
                    0
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 필터 섹션 */}
        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 mb-8">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">필터</h3>
          <div className="flex flex-wrap gap-4">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                기관 선택
              </label>
              <select
                value={selectedInstitution}
                onChange={(e) => setSelectedInstitution(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="전체">전체 기관</option>
                {institutions.map((institution) => (
                  <option key={institution} value={institution}>
                    {institution}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                과목 유형
              </label>
              <select
                value={selectedCourseType}
                onChange={(e) => setSelectedCourseType(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="전체">전체 과목유형</option>
                {courseTypes.map((courseType) => (
                  <option key={courseType} value={courseType}>
                    {courseType}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <button
                onClick={() => {
                  setSelectedInstitution("전체");
                  setSelectedCourseType("전체");
                }}
                className="px-4 py-2 bg-gray-500 hover:bg-gray-600 text-white rounded-lg font-medium"
              >
                필터 초기화
              </button>
            </div>
          </div>
          <div className="mt-4 text-sm text-gray-600">
            {selectedInstitution !== "전체" || selectedCourseType !== "전체" ? (
              <span>
                필터링된 결과:{" "}
                <span className="font-semibold">
                  {Object.keys(groupedRules).length}개 기관
                </span>
                , 총{" "}
                <span className="font-semibold">
                  {filteredRules.length}개 규칙
                </span>
              </span>
            ) : (
              <span>
                전체 결과:{" "}
                <span className="font-semibold">
                  {Object.keys(groupedRules).length}개 기관
                </span>
                , 총{" "}
                <span className="font-semibold">{rules.length}개 규칙</span>
              </span>
            )}
          </div>
        </div>

        {/* 기관별 수당 기준 */}
        <div className="space-y-8">
          {Object.keys(groupedRules).length === 0 ? (
            <div className="bg-white rounded-xl p-8 shadow-sm border border-gray-100 text-center">
              <div className="text-gray-400 mb-4">
                <Building2 className="w-16 h-16 mx-auto" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-2">
                필터링된 결과가 없습니다
              </h3>
              <p className="text-gray-600 mb-4">
                선택한 필터 조건에 맞는 수당 기준이 없습니다.
              </p>
              <button
                onClick={() => {
                  setSelectedInstitution("전체");
                  setSelectedCourseType("전체");
                }}
                className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium"
              >
                필터 초기화
              </button>
            </div>
          ) : (
            Object.entries(groupedRules).map(
              ([institution, institutionRules]) => (
                <div
                  key={institution}
                  className="bg-white rounded-xl shadow-sm border border-gray-100"
                >
                  <div className="p-6 border-b border-gray-100">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xl font-semibold text-gray-900">
                        {institution}
                      </h2>
                      <button
                        onClick={() => handleAddForInstitution(institution)}
                        className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center space-x-2"
                      >
                        <span>+</span>
                        <span>이 기관에 추가</span>
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            과목유형
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            매출(1과목)
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            적용매출
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            수당비율
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            계산된 수당
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            작업
                          </th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {institutionRules
                          .sort((a, b) => b.sales_amount - a.sales_amount)
                          .map((rule) => (
                            <tr key={rule.id}>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                                  {rule.course_type}
                                </span>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 bg-gray-50">
                                {rule.sales_amount.toLocaleString()}원
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {rule.applied_sales.toLocaleString()}원
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {rule.commission_rate}%
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-blue-600 bg-yellow-50">
                                {Math.floor(
                                  (rule.applied_sales * rule.commission_rate) /
                                    100
                                ).toLocaleString()}
                                원
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                <div className="flex space-x-2">
                                  <button
                                    onClick={() => handleEdit(rule)}
                                    className="text-blue-600 hover:text-blue-800"
                                  >
                                    <Edit className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => handleDelete(rule.id)}
                                    className="text-red-600 hover:text-red-800"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            )
          )}
        </div>

        {/* 새 규칙 추가 버튼 */}
        <div className="mt-8">
          <button
            onClick={handleAddNew}
            className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-medium flex items-center space-x-2"
          >
            <Plus className="w-5 h-5" />
            <span>새 규칙 추가</span>
          </button>
        </div>

        {/* 편집 모달 */}
        {editingRule && (
          <div className="fixed inset-0 bg-[#00000090] flex items-center justify-center z-50">
            <div className="bg-white rounded-xl p-6 w-full max-w-md">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">
                  {isAddingNew ? "새 규칙 추가" : "규칙 편집"}
                </h3>
                <button
                  onClick={() => {
                    setEditingRule(null);
                    setIsAddingNew(false);
                  }}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div
                className="space-y-4"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && e.ctrlKey) {
                    handleSave();
                  }
                }}
              >
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    기관명
                  </label>
                  <input
                    type="text"
                    value={editingRule.institution_name}
                    onChange={(e) =>
                      setEditingRule({
                        ...editingRule,
                        institution_name: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="예: 해밀"
                    autoFocus={isAddingNew}
                    onFocus={(e) => e.target.select()}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    과목 유형
                  </label>
                  <select
                    value={editingRule.course_type}
                    onChange={(e) =>
                      setEditingRule({
                        ...editingRule,
                        course_type: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    {courseTypes.map((courseType) => (
                      <option key={courseType} value={courseType}>
                        {courseType}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    매출(1과목)
                  </label>
                  <input
                    type="number"
                    value={editingRule.sales_amount}
                    onChange={(e) =>
                      setEditingRule({
                        ...editingRule,
                        sales_amount: parseInt(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="150000"
                    onFocus={(e) => e.target.select()}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    적용매출
                  </label>
                  <input
                    type="number"
                    value={editingRule.applied_sales}
                    onChange={(e) =>
                      setEditingRule({
                        ...editingRule,
                        applied_sales: parseInt(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="126000"
                    onFocus={(e) => e.target.select()}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    수당비율 (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingRule.commission_rate}
                    onChange={(e) =>
                      setEditingRule({
                        ...editingRule,
                        commission_rate: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="43.00"
                    onFocus={(e) => e.target.select()}
                  />
                </div>

                {/* 실시간 수당 계산 미리보기 */}
                {editingRule.applied_sales > 0 &&
                  editingRule.commission_rate > 0 && (
                    <div className="p-4 bg-yellow-50 rounded-lg border border-yellow-200">
                      <div className="text-sm font-medium text-yellow-800 mb-2">
                        💰 수당 계산 미리보기
                      </div>
                      <div className="text-lg font-bold text-yellow-900">
                        {Math.floor(
                          (editingRule.applied_sales *
                            editingRule.commission_rate) /
                            100
                        ).toLocaleString()}
                        원
                      </div>
                      <div className="text-xs text-yellow-700 mt-1">
                        적용매출 {editingRule.applied_sales.toLocaleString()}원
                        × {editingRule.commission_rate}%
                      </div>
                    </div>
                  )}
              </div>

              <div className="flex space-x-3 mt-6">
                <button
                  onClick={handleSave}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 px-4 rounded-lg font-medium flex items-center justify-center space-x-2"
                  title="Ctrl+Enter로 빠른 저장"
                >
                  <Save className="w-4 h-4" />
                  <span>저장 (Ctrl+Enter)</span>
                </button>
                <button
                  onClick={() => {
                    setEditingRule(null);
                    setIsAddingNew(false);
                  }}
                  className="flex-1 bg-gray-300 hover:bg-gray-400 text-gray-700 py-2 px-4 rounded-lg font-medium"
                >
                  취소
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
