"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Header from "@/components/Navigation";
import { supabase } from "@/lib/supabase";
import { formatPhoneNumber, unformatPhoneNumber } from "@/lib/utils";

interface ProspectData {
  id: string;
  courseType: string;
  course: string;
  institution: string;
  customerName: string;
  contact: string;
  education: string;
  registrationDate: string;
}

export default function ProspectRegisterPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [prospectData, setProspectData] = useState<ProspectData[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [customerContacts, setCustomerContacts] = useState<Set<string>>(
    new Set()
  );
  const [filters, setFilters] = useState({
    year: "2025",
    month: "전체",
  });

  const [formData, setFormData] = useState({
    courseType: "학점은행제",
    course: "사회복지사2급",
    institution: "한평생학점은행",
    customerName: "",
    contact: "",
    education: "고등학교 졸업",
  });
  const [editingItem, setEditingItem] = useState<ProspectData | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  // 페이징 상태
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);

  // 선택 삭제 상태
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [isDeletingSelected, setIsDeletingSelected] = useState(false);

  // customer 테이블에서 연락처 번호들 가져오기
  const fetchCustomerContacts = async () => {
    try {
      const { data, error } = await supabase
        .from("customers")
        .select("contact");

      if (error) {
        logger.error("고객 연락처 데이터 가져오기 오류:", error);
        return;
      }

      const contacts = new Set(
        data
          ?.map((item) => unformatPhoneNumber(item.contact || ""))
          .filter(Boolean) || []
      );
      logger.log("Customer contacts loaded:", Array.from(contacts));
      setCustomerContacts(contacts);
    } catch (error) {
      logger.error("고객 연락처 데이터 가져오기 오류:", error);
    }
  };

  // 가망고객 데이터 가져오기 (현재 사용자별로 필터링)
  const fetchProspectData = async () => {
    if (!user?.id) return;

    setIsLoadingData(true);
    try {
      const { data, error } = await supabase
        .from("prospects")
        .select("*")
        .eq("user_id", user.id) // 현재 로그인한 사용자만
        .order("created_at", { ascending: false });

      if (error) {
        logger.error("가망고객 데이터 가져오기 오류:", error);
        return;
      }

      const mappedData =
        data?.map((item) => ({
          id: item.id,
          courseType: item.course_type || "",
          course: item.course || "",
          institution: item.institution || "",
          customerName: item.customer_name || "",
          contact: item.contact || "",
          education: item.education || "",
          registrationDate: item.created_at?.split("T")[0] || "",
        })) || [];

      logger.log(
        "Prospect contacts:",
        mappedData.map((item) => item.contact)
      );
      setProspectData(mappedData);
    } catch (error) {
      logger.error("가망고객 데이터 가져오기 오류:", error);
    } finally {
      setIsLoadingData(false);
    }
  };

  useEffect(() => {
    if (!isLoading && !user) {
      router.push("/auth/login");
    } else if (user?.id) {
      fetchCustomerContacts();
      fetchProspectData();
    }
  }, [user?.id, isLoading, router]);

  // 필터링된 데이터 계산
  const filteredProspectData = prospectData.filter((item) => {
    const itemDate = new Date(item.registrationDate);
    const itemYear = itemDate.getFullYear().toString();
    const itemMonth = (itemDate.getMonth() + 1).toString();

    const matchesYear = filters.year === "전체" || itemYear === filters.year;

    let matchesMonth = true;
    if (filters.month !== "전체") {
      const monthMap: { [key: string]: string } = {
        "1월": "1",
        "2월": "2",
        "3월": "3",
        "4월": "4",
        "5월": "5",
        "6월": "6",
        "7월": "7",
        "8월": "8",
        "9월": "9",
        "10월": "10",
        "11월": "11",
        "12월": "12",
      };
      const targetMonth = monthMap[filters.month];
      matchesMonth = itemMonth === targetMonth;
    }

    return matchesYear && matchesMonth;
  });

  // 페이징 계산
  const totalPages = Math.ceil(filteredProspectData.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentData = filteredProspectData.slice(startIndex, endIndex);

  // 페이지 변경 시 스크롤 맨 위로
  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    setSelectedItems(new Set()); // 페이지 변경 시 선택 상태 초기화
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // 필터 변경 시 첫 페이지로
  useEffect(() => {
    setCurrentPage(1);
    setSelectedItems(new Set()); // 필터 변경 시 선택 상태 초기화
  }, [filters]);

  const handleInputChange = (field: string, value: string) => {
    if (field === "contact") {
      const formatted = formatPhoneNumber(value);
      setFormData((prev) => ({ ...prev, [field]: formatted }));
    } else {
      setFormData((prev) => ({ ...prev, [field]: value }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.name) return;

    setIsSubmitting(true);
    setMessage(null);

    try {
      if (isEditing && editingItem) {
        // 수정
        const { error } = await supabase
          .from("prospects")
          .update({
            course_type: formData.courseType,
            course: formData.course,
            institution: formData.institution,
            customer_name: formData.customerName,
            contact: unformatPhoneNumber(formData.contact),
            education: formData.education,
          })
          .eq("id", editingItem.id);

        if (error) {
          logger.error("가망고객 수정 오류:", error);
          setMessage({
            type: "error",
            text: "가망고객 수정에 실패했습니다. 다시 시도해주세요.",
          });
          return;
        }

        setMessage({
          type: "success",
          text: "가망고객이 성공적으로 수정되었습니다.",
        });
      } else {
        // 등록
        const { data, error } = await supabase
          .from("prospects")
          .insert({
            user_id: user.id,
            course_type: formData.courseType,
            course: formData.course,
            institution: formData.institution,
            customer_name: formData.customerName,
            contact: unformatPhoneNumber(formData.contact),
            education: formData.education,
          })
          .select()
          .single();

        if (error) {
          logger.error("가망고객 등록 오류:", error);
          setMessage({
            type: "error",
            text: "가망고객 등록에 실패했습니다. 다시 시도해주세요.",
          });
          return;
        }

        setMessage({
          type: "success",
          text: "가망고객이 성공적으로 등록되었습니다.",
        });
      }

      // 폼 초기화
      resetForm();

      // 데이터 다시 가져오기
      await fetchProspectData();

      // 3초 후 메시지 제거
      setTimeout(() => {
        setMessage(null);
      }, 3000);
    } catch (error) {
      logger.error("가망고객 처리 오류:", error);
      setMessage({
        type: "error",
        text: isEditing
          ? "가망고객 수정 중 오류가 발생했습니다."
          : "가망고객 등록 중 오류가 발생했습니다.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // 폼 초기화 함수
  const resetForm = () => {
    setFormData({
      courseType: "학점은행제",
      course: "사회복지사2급",
      institution: "한평생학점은행",
      customerName: "",
      contact: "",
      education: "고등학교 졸업",
    });
    setEditingItem(null);
    setIsEditing(false);
  };

  // 수정 함수
  const handleEdit = (item: ProspectData) => {
    setEditingItem(item);
    setIsEditing(true);
    setFormData({
      courseType: item.courseType,
      course: item.course,
      institution: item.institution,
      customerName: item.customerName,
      contact: formatPhoneNumber(item.contact),
      education: item.education,
    });
  };

  // 삭제 함수
  const handleDelete = async (id: string) => {
    if (!confirm("정말로 이 가망고객을 삭제하시겠습니까?")) {
      return;
    }

    try {
      const { error } = await supabase.from("prospects").delete().eq("id", id);

      if (error) {
        logger.error("가망고객 삭제 오류:", error);
        setMessage({
          type: "error",
          text: "가망고객 삭제에 실패했습니다. 다시 시도해주세요.",
        });
        return;
      }

      setMessage({
        type: "success",
        text: "가망고객이 성공적으로 삭제되었습니다.",
      });

      // 데이터 다시 가져오기
      await fetchProspectData();

      // 3초 후 메시지 제거
      setTimeout(() => {
        setMessage(null);
      }, 3000);
    } catch (error) {
      logger.error("가망고객 삭제 오류:", error);
      setMessage({
        type: "error",
        text: "가망고객 삭제 중 오류가 발생했습니다.",
      });
    }
  };

  // 선택 삭제 함수들
  const handleSelectItem = (id: string) => {
    setSelectedItems((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  };

  const handleSelectAll = () => {
    if (selectedItems.size === currentData.length) {
      setSelectedItems(new Set());
    } else {
      setSelectedItems(new Set(currentData.map((item) => item.id)));
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedItems.size === 0) return;

    if (
      !confirm(`선택한 ${selectedItems.size}명의 가망고객을 삭제하시겠습니까?`)
    ) {
      return;
    }

    setIsDeletingSelected(true);
    try {
      const { error } = await supabase
        .from("prospects")
        .delete()
        .in("id", Array.from(selectedItems));

      if (error) {
        logger.error("선택 삭제 오류:", error);
        setMessage({
          type: "error",
          text: "선택한 가망고객 삭제에 실패했습니다. 다시 시도해주세요.",
        });
        return;
      }

      setMessage({
        type: "success",
        text: `${selectedItems.size}명의 가망고객이 성공적으로 삭제되었습니다.`,
      });

      // 선택 상태 초기화
      setSelectedItems(new Set());

      // 데이터 다시 가져오기
      await fetchProspectData();

      // 3초 후 메시지 제거
      setTimeout(() => {
        setMessage(null);
      }, 3000);
    } catch (error) {
      logger.error("선택 삭제 오류:", error);
      setMessage({
        type: "error",
        text: "선택한 가망고객 삭제 중 오류가 발생했습니다.",
      });
    } finally {
      setIsDeletingSelected(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">로딩 중...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-600">로그인이 필요합니다.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      <Header />

      {/* 메시지 표시 */}
      {message && (
        <div
          className={`fixed top-20 left-1/2 transform -translate-x-1/2 z-50 px-6 py-3 rounded-lg shadow-lg ${
            message.type === "success"
              ? "bg-green-500 text-white"
              : "bg-red-500 text-white"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="flex h-screen">
        {/* 왼쪽 패널 */}
        <div className="w-1/4 bg-gray-50 p-6 overflow-y-auto">
          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">
                {isEditing ? "가망고객 수정" : "가망고객 등록"}
              </h3>
              {isEditing && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-sm text-gray-500 hover:text-gray-700"
                >
                  취소
                </button>
              )}
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* 과정 유형 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  과정 유형
                </label>
                <select
                  className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.courseType}
                  onChange={(e) =>
                    handleInputChange("courseType", e.target.value)
                  }
                >
                  <option value="학점은행제">학점은행제</option>
                  <option value="유학">유학</option>
                  <option value="어학연수">어학연수</option>
                  <option value="기타">기타</option>
                </select>
              </div>

              {/* 과정 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  과정
                </label>
                <select
                  className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.course}
                  onChange={(e) => handleInputChange("course", e.target.value)}
                >
                  <option value="사회복지사2급">사회복지사2급</option>
                  <option value="보육교사2급">보육교사2급</option>
                  <option value="한국어교원">한국어교원</option>
                  <option value="평생교육사">평생교육사</option>
                  <option value="아동학사">아동학사</option>
                  <option value="사회복지학사">사회복지학사</option>
                  <option value="기타">기타</option>
                </select>
              </div>

              {/* 기관 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  기관
                </label>
                <select
                  className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.institution}
                  onChange={(e) =>
                    handleInputChange("institution", e.target.value)
                  }
                >
                  <option value="한평생학점은행">한평생학점은행</option>
                  <option value="한국평생교육진흥원">한국평생교육진흥원</option>
                  <option value="기타">기타</option>
                </select>
              </div>

              {/* 고객명 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  고객명
                </label>
                <input
                  type="text"
                  required
                  className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.customerName}
                  onChange={(e) =>
                    handleInputChange("customerName", e.target.value)
                  }
                  placeholder="고객명"
                />
              </div>

              {/* 연락처 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  연락처
                </label>
                <input
                  type="tel"
                  required
                  className={`w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm ${
                    customerContacts.has(unformatPhoneNumber(formData.contact))
                      ? "ring-2 ring-blue-500 bg-blue-50"
                      : ""
                  }`}
                  value={formData.contact}
                  onChange={(e) => handleInputChange("contact", e.target.value)}
                  placeholder="010-0000-0000"
                />
                {customerContacts.has(
                  unformatPhoneNumber(formData.contact)
                ) && (
                  <p className="text-xs text-blue-600 mt-1">
                    ⚠️ 이미 등록된 고객 번호입니다
                  </p>
                )}
              </div>

              {/* 교육수준 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  교육수준
                </label>
                <select
                  className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.education}
                  onChange={(e) =>
                    handleInputChange("education", e.target.value)
                  }
                >
                  <option value="고등학교 졸업">고등학교 졸업</option>
                  <option value="대학교 졸업">대학교 졸업</option>
                  <option value="대학원 졸업">대학원 졸업</option>
                  <option value="기타">기타</option>
                </select>
              </div>

              {/* 버튼 */}
              <div className="flex space-x-3 pt-6">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-green-700 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting
                    ? isEditing
                      ? "수정 중..."
                      : "등록 중..."
                    : isEditing
                    ? "가망고객 수정"
                    : "가망고객 등록"}
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition-colors text-sm font-medium"
                >
                  초기화
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* 오른쪽 메인 콘텐츠 - 가망고객 리스트 */}
        <div className="flex-1 p-8 overflow-y-auto min-w-0">
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            {/* 헤더 */}
            <div className="bg-blue-600 px-8 py-6">
              <h1 className="text-2xl font-bold text-white">가망고객 목록</h1>
              <p className="text-green-100 mt-2">
                등록된 가망고객 목록을 확인할 수 있습니다.
              </p>
            </div>

            {/* 필터링 컨트롤 */}
            <div className="px-8 py-4 bg-gray-50 border-b border-gray-200">
              <div className="flex gap-4 items-center justify-between">
                <div className="flex gap-4 items-center">
                  <select
                    className="bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    value={filters.year}
                    onChange={(e) =>
                      setFilters({ ...filters, year: e.target.value })
                    }
                  >
                    <option value="2024">2024</option>
                    <option value="2025">2025</option>
                    <option value="2026">2026</option>
                  </select>
                  <select
                    className="bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    value={filters.month}
                    onChange={(e) =>
                      setFilters({ ...filters, month: e.target.value })
                    }
                  >
                    <option value="전체">전체</option>
                    <option value="1월">1월</option>
                    <option value="2월">2월</option>
                    <option value="3월">3월</option>
                    <option value="4월">4월</option>
                    <option value="5월">5월</option>
                    <option value="6월">6월</option>
                    <option value="7월">7월</option>
                    <option value="8월">8월</option>
                    <option value="9월">9월</option>
                    <option value="10월">10월</option>
                    <option value="11월">11월</option>
                    <option value="12월">12월</option>
                  </select>
                  <div className="text-sm text-gray-600">
                    총 {filteredProspectData.length}명
                  </div>
                </div>

                {/* 선택 삭제 버튼 */}
                {selectedItems.size > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-600">
                      {selectedItems.size}명 선택됨
                    </span>
                    <button
                      onClick={handleDeleteSelected}
                      disabled={isDeletingSelected}
                      className="bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isDeletingSelected ? "삭제 중..." : "선택 삭제"}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* 가망고객 리스트 */}
            <div className="p-8">
              {isLoadingData ? (
                <div className="flex items-center justify-center py-8">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-green-600"></div>
                  <span className="ml-2 text-gray-600">로딩 중...</span>
                </div>
              ) : filteredProspectData.length === 0 ? (
                <div className="text-center py-8">
                  <div className="text-gray-400 text-4xl mb-4">📋</div>
                  <h3 className="text-lg font-medium text-gray-900 mb-2">
                    등록된 가망고객이 없습니다
                  </h3>
                  <p className="text-gray-500">
                    왼쪽 폼에서 가망고객을 등록해보세요.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-gray-50">
                        <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider border-b w-12">
                          <input
                            type="checkbox"
                            checked={
                              selectedItems.size === currentData.length &&
                              currentData.length > 0
                            }
                            onChange={handleSelectAll}
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">
                          과정유형
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">
                          과정
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">
                          기관
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">
                          고객명
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">
                          연락처
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">
                          교육수준
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">
                          등록일
                        </th>
                        <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider border-b">
                          액션
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {currentData.map((item) => (
                        <tr key={item.id} className="hover:bg-gray-50">
                          <td className="px-4 py-4 whitespace-nowrap text-center">
                            <input
                              type="checkbox"
                              checked={selectedItems.has(item.id)}
                              onChange={() => handleSelectItem(item.id)}
                              className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                            />
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                            {item.courseType}
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                            {item.course}
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                            {item.institution}
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                            {item.customerName}
                          </td>
                          <td
                            className={`px-4 py-4 whitespace-nowrap text-sm ${
                              customerContacts.has(item.contact)
                                ? "text-blue-600 font-semibold bg-blue-50"
                                : "text-gray-900"
                            }`}
                          >
                            {formatPhoneNumber(item.contact)}
                            {customerContacts.has(item.contact) && (
                              <span className="ml-2 text-xs text-blue-500">
                                (기존고객)
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                            {item.education}
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                            {item.registrationDate}
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900 text-center">
                            <div className="flex space-x-2 justify-center">
                              <button
                                onClick={() => handleEdit(item)}
                                className="text-blue-600 hover:text-blue-800 text-xs font-medium"
                              >
                                수정
                              </button>
                              <button
                                onClick={() => handleDelete(item.id)}
                                className="text-red-600 hover:text-red-800 text-xs font-medium"
                              >
                                삭제
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 페이징 */}
            {totalPages > 1 && (
              <div className="px-8 py-4 bg-gray-50 border-t border-gray-200">
                <div className="flex items-center justify-between">
                  <div className="text-sm text-gray-600">
                    {startIndex + 1}-
                    {Math.min(endIndex, filteredProspectData.length)} /{" "}
                    {filteredProspectData.length}명
                  </div>
                  <div className="flex space-x-2">
                    <button
                      onClick={() => handlePageChange(currentPage - 1)}
                      disabled={currentPage === 1}
                      className="px-3 py-1 text-sm border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      이전
                    </button>

                    {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                      (page) => (
                        <button
                          key={page}
                          onClick={() => handlePageChange(page)}
                          className={`px-3 py-1 text-sm border rounded ${
                            currentPage === page
                              ? "bg-blue-600 text-white border-blue-600"
                              : "border-gray-300 hover:bg-gray-50"
                          }`}
                        >
                          {page}
                        </button>
                      )
                    )}

                    <button
                      onClick={() => handlePageChange(currentPage + 1)}
                      disabled={currentPage === totalPages}
                      className="px-3 py-1 text-sm border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      다음
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
