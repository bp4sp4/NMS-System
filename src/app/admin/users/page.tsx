"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useMemo } from "react";
import { supabase } from "@/lib/supabase";
import * as XLSX from "xlsx";
import Pagination from "@/components/Pagination";
import styles from "./page.module.css";
import { getUserAffiliation, getTeamLeader, buildAffiliationOptions } from "@/constants/teamAffiliations";
import { Download } from "lucide-react";

interface UserData {
  id: string;
  email: string;
  name: string;
  branch: string;
  team: string;
  position_id: number | null;
  position_name?: string;
  is_admin: boolean;
  is_super_admin: boolean;
  created_at: string;
  updated_at: string;
  hire_date?: string;
  bank?: string;
  bank_account?: string;
  contact?: string;
  address?: string;
  detail_address?: string;
  resident_number?: string;
  resident_number_raw?: string; // 마스터 어드민용 실제 주민번호
  resident_certificate?: string; // 주민등록등본 파일 경로
  bank_statement?: string; // 통장사본 파일 경로
}

export default function SuperAdminUsersPage() {
  const { user, isLoading, removeUser } = useAuth();
  const router = useRouter();
  const [filters, setFilters] = useState({
    affiliation: "전체",
    position: "전체",
    adminStatus: "전체",
  });
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [selectAll, setSelectAll] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [usersData, setUsersData] = useState<UserData[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | string[] | null>(
    null
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [selectedUserProfile, setSelectedUserProfile] = useState<UserData | null>(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUserName, setSelectedUserName] = useState<string | null>(null);
  const [userPassword, setUserPassword] = useState<string | null>(null);
  const [isLoadingPassword, setIsLoadingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // 비밀번호 보기 함수
  const handleViewPassword = async (userId: string) => {
    const user = usersData.find(u => u.id === userId);
    if (!user) return;

    setSelectedUserId(userId);
    setSelectedUserName(user.name);
    setShowPasswordModal(true);
    setIsLoadingPassword(true);
    setUserPassword(null);
    setPasswordError(null);

    try {
      const response = await fetch(`/api/admin/get-password?userId=${userId}`);
      const data = await response.json();

      if (data.success && data.password) {
        setUserPassword(data.password);
      } else {
        setPasswordError(data.error || "비밀번호를 조회할 수 없습니다.");
      }
    } catch (error) {
      logger.error("비밀번호 조회 오류:", error);
      setPasswordError("비밀번호 조회 중 오류가 발생했습니다.");
    } finally {
      setIsLoadingPassword(false);
    }
  };

  const affiliationOptions = useMemo(
    () => buildAffiliationOptions(usersData),
    [usersData]
  );

  // 검색 텍스트 하이라이트 함수
  const highlightSearchTerm = (text: string, searchTerm: string) => {
    if (!searchTerm.trim()) return text;

    const regex = new RegExp(`(${searchTerm})`, "gi");
    const parts = text.split(regex);

    return parts.map((part, index) =>
      regex.test(part) ? (
        <span key={index} className="bg-yellow-200 text-yellow-900 font-medium">
          {part}
        </span>
      ) : (
        part
      )
    );
  };

  // 슈퍼 어드민 권한 체크
  useEffect(() => {
    if (!isLoading && (!user || !user.is_super_admin)) {
      router.push("/");
    }
  }, [user, isLoading, router]);

  // 전체 사용자 데이터 가져오기
  const fetchUsersData = useCallback(async () => {
    setIsLoadingData(true);
    try {
      // 먼저 직급 정보를 가져오기
      const { data: positionsData, error: positionsError } = await supabase
        .from("positions")
        .select("id, name")
        .eq("is_active", true)
        .order("level", { ascending: true });

      if (positionsError) {
        logger.error("직급 정보 조회 오류:", positionsError);
        return;
      }

      // 직급 맵 생성
      const positionMap: { [key: number]: string } = {};
      positionsData?.forEach((position) => {
        positionMap[position.id] = position.name;
      });

      logger.log("직급 맵 생성:", positionMap);

      // 기본 사용자 정보 가져오기
      const { data: usersData, error: usersError } = await supabase
        .from("users")
        .select("*")
        .order("created_at", { ascending: false });

      if (usersError) {
        logger.error("사용자 데이터 가져오기 오류:", usersError);
        return;
      }

      // 각 사용자별로 프로필 정보 가져오기
      const usersWithProfiles = await Promise.all(
        (usersData || []).map(async (user) => {
          try {
            const { data: profileData, error: profileError } = await supabase
              .from("user_profiles")
              .select(
                "hire_date, bank, bank_account, contact, address, detail_address, resident_number, resident_number_raw, resident_certificate, bank_statement"
              )
              .eq("user_id", user.id)
              .single();

            if (profileError) {
              logger.warn(
                `사용자 ${user.name}의 프로필 조회 오류:`,
                profileError
              );
            }

            return {
              id: user.id,
              email: user.email || "",
              name: user.name || "",
              branch: user.branch || "",
              team: user.team || "",
              position_id: user.position_id || null,
              position_name: user.position_id
                ? positionMap[user.position_id] || "미지정"
                : "미지정",
              is_admin: user.is_admin || false,
              is_super_admin: user.is_super_admin || false,
              created_at: user.created_at?.split("T")[0] || "",
              updated_at: user.updated_at?.split("T")[0] || "",
              hire_date: profileData?.hire_date || "",
              bank: profileData?.bank || "",
              bank_account: profileData?.bank_account || "",
              contact: profileData?.contact || "",
              address: profileData?.address || "",
              detail_address: profileData?.detail_address || "",
              resident_number: profileData?.resident_number || "",
              resident_number_raw: profileData?.resident_number_raw || "",
              resident_certificate: profileData?.resident_certificate || "",
              bank_statement: profileData?.bank_statement || "",
            };
          } catch (error) {
            logger.error(`사용자 ${user.name}의 프로필 처리 오류:`, error);
            // 에러가 발생해도 기본 사용자 정보는 반환
            return {
              id: user.id,
              email: user.email || "",
              name: user.name || "",
              branch: user.branch || "",
              team: user.team || "",
              position_id: user.position_id || null,
              position_name: user.position_id
                ? positionMap[user.position_id] || "미지정"
                : "미지정",
              is_admin: user.is_admin || false,
              is_super_admin: user.is_super_admin || false,
              created_at: user.created_at?.split("T")[0] || "",
              updated_at: user.updated_at?.split("T")[0] || "",
              hire_date: "",
              bank: "",
              bank_account: "",
              contact: "",
              address: "",
              detail_address: "",
              resident_number: "",
              resident_number_raw: "",
            };
          }
        })
      );

      setUsersData(usersWithProfiles);
    } catch (error) {
      logger.error("사용자 데이터 가져오기 오류:", error);
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (user && user.is_super_admin) {
      fetchUsersData();
    }
  }, [user, fetchUsersData]);

  // 필터링된 데이터 계산
  const filteredUsersData = usersData.filter((item) => {
    const searchLower = searchTerm.toLowerCase();
    const affiliation = getUserAffiliation(item);
    const matchesSearch =
      item.name.toLowerCase().includes(searchLower) ||
      item.email.toLowerCase().includes(searchLower) ||
      (item.branch && item.branch.toLowerCase().includes(searchLower)) ||
      affiliation.toLowerCase().includes(searchLower);

    const matchesAffiliation =
      filters.affiliation === "전체" ||
      (filters.affiliation === "소속 없음" && affiliation === "-") ||
      filters.affiliation === affiliation;
    const matchesPosition =
      filters.position === "전체" || item.position_name === filters.position;
    const matchesAdminStatus =
      filters.adminStatus === "전체" ||
      (filters.adminStatus === "관리자" && item.is_admin) ||
      (filters.adminStatus === "슈퍼어드민" && item.is_super_admin) ||
      (filters.adminStatus === "일반사용자" &&
        !item.is_admin &&
        !item.is_super_admin);

    return (
      matchesSearch &&
      matchesAffiliation &&
      matchesPosition &&
      matchesAdminStatus
    );
  });

  // 통계 계산
  const totalUsers = filteredUsersData.length;
  const adminUsers = filteredUsersData.filter((item) => item.is_admin).length;
  const superAdminUsers = filteredUsersData.filter(
    (item) => item.is_super_admin
  ).length;
  const regularUsers = filteredUsersData.filter(
    (item) => !item.is_admin && !item.is_super_admin
  ).length;

  // 전체 선택/해제
  const handleSelectAll = () => {
    if (selectAll) {
      setSelectedItems([]);
    } else {
      setSelectedItems(filteredUsersData.map((item) => item.id));
    }
    setSelectAll(!selectAll);
  };

  // 개별 항목 선택/해제
  const handleSelectItem = (id: string) => {
    if (selectedItems.includes(id)) {
      setSelectedItems(selectedItems.filter((item) => item !== id));
    } else {
      setSelectedItems([...selectedItems, id]);
    }
  };

  // 페이지네이션
  const totalPages = Math.ceil(filteredUsersData.length / pageSize);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const paginatedData = filteredUsersData.slice(startIndex, endIndex);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    setSelectedItems([]);
    setSelectAll(false);
  };

  const handlePageSizeChange = (newPageSize: number) => {
    setPageSize(newPageSize);
    setCurrentPage(1); // 페이지 크기 변경 시 첫 페이지로 이동
    setSelectedItems([]);
    setSelectAll(false);
  };

  // 개별 사용자 삭제
  const handleDeleteUser = (userId: string) => {
    setDeleteTarget(userId);
    setShowDeleteModal(true);
  };

  // 선택된 사용자들 일괄 삭제
  const handleBulkDelete = () => {
    if (selectedItems.length === 0) {
      alert("삭제할 사용자를 선택해주세요.");
      return;
    }
    setDeleteTarget(selectedItems);
    setShowDeleteModal(true);
  };

  // 실제 삭제 실행
  const confirmDelete = async () => {
    if (!deleteTarget) return;

    setIsDeleting(true);
    try {
      if (Array.isArray(deleteTarget)) {
        // 일괄 삭제
        for (const userId of deleteTarget) {
          await removeUser(userId);
        }
        setSelectedItems([]);
        setSelectAll(false);
        alert(`${deleteTarget.length}명의 사용자가 삭제되었습니다.`);
      } else {
        // 개별 삭제
        await removeUser(deleteTarget);
        alert("사용자가 삭제되었습니다.");
      }

      // 데이터 새로고침
      await fetchUsersData();
    } catch (error) {
      logger.error("사용자 삭제 오류:", error);
      alert("사용자 삭제 중 오류가 발생했습니다.");
    } finally {
      setIsDeleting(false);
      setShowDeleteModal(false);
      setDeleteTarget(null);
    }
  };

  // 삭제 모달 닫기
  const cancelDelete = () => {
    setShowDeleteModal(false);
    setDeleteTarget(null);
  };

  // 엑셀 다운로드
  const handleExcelDownload = () => {
    try {
      const excelData = filteredUsersData.map((item) => ({
        이메일: item.email,
        이름: item.name,
        소속: getUserAffiliation(item),
        직급: item.position_name || "미지정",
        관리자여부: item.is_admin ? "예" : "아니오",
        슈퍼어드민여부: item.is_super_admin ? "예" : "아니오",
        입사일: item.hire_date,
        은행: item.bank,
        계좌번호: item.bank_account,
        연락처: item.contact,
        주소: item.address,
        상세주소: item.detail_address,
        주민번호: item.resident_number_raw || item.resident_number,
        가입일: item.created_at,
        수정일: item.updated_at,
      }));

      const ws = XLSX.utils.json_to_sheet(excelData);

      const colWidths = [
        { wch: 20 },
        { wch: 10 },
        { wch: 15 },
        { wch: 10 },
        { wch: 8 },
        { wch: 10 },
        { wch: 12 },
        { wch: 12 },
        { wch: 15 },
        { wch: 20 },
        { wch: 30 },
        { wch: 15 },
        { wch: 15 },
        { wch: 12 },
        { wch: 12 },
      ];
      ws["!cols"] = colWidths;

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "전체회원관리");

      const now = new Date();
      const dateString = now.toISOString().split("T")[0];
      const fileName = `전체회원관리_${dateString}.xlsx`;

      XLSX.writeFile(wb, fileName);

      alert("엑셀 파일이 성공적으로 다운로드되었습니다.");
    } catch (error) {
      logger.error("엑셀 다운로드 오류:", error);
      alert("엑셀 파일 다운로드 중 오류가 발생했습니다.");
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

  if (!user || !user.is_super_admin) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-500 text-6xl mb-4">🚫</div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">
            접근 권한이 없습니다
          </h1>
          <p className="text-gray-600">
            슈퍼 어드민만 접근할 수 있는 페이지입니다.
          </p>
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
            전체 회원 관리
          </h1>
          <p className="text-gray-600">
            모든 사용자의 정보를 조회하고 관리할 수 있습니다.
          </p>
        </div>

        {/* 통계 카드 */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="text-2xl font-bold text-blue-600">{totalUsers}</div>
            <div className="text-sm text-gray-600">전체 회원</div>
          </div>
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="text-2xl font-bold text-green-600">
              {adminUsers}
            </div>
            <div className="text-sm text-gray-600">관리자</div>
          </div>
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="text-2xl font-bold text-blue-600">
              {superAdminUsers}
            </div>
            <div className="text-sm text-gray-600">어드민</div>
          </div>
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="text-2xl font-bold text-orange-600">
              {regularUsers}
            </div>
            <div className="text-sm text-gray-600">일반 사용자</div>
          </div>
        </div>

        {/* 필터 및 검색 */}
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 mb-6">
          <div className="flex flex-wrap gap-4 items-center">
            <div className="flex gap-4 items-center">
              <select
                className="bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                value={filters.affiliation}
                onChange={(e) =>
                  setFilters({ ...filters, affiliation: e.target.value })
                }
              >
                <option value="전체">전체 소속</option>
                <option value="소속 없음">소속 없음</option>
                {affiliationOptions.map((affiliation) => (
                  <option key={affiliation} value={affiliation}>
                    {affiliation}
                  </option>
                ))}
              </select>
              <select
                className="bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                value={filters.position}
                onChange={(e) =>
                  setFilters({ ...filters, position: e.target.value })
                }
              >
                <option value="전체">전체 직급</option>
                <option value="프리랜서">프리랜서</option>
                <option value="사원(EC)">사원(EC)</option>
                <option value="사원">사원</option>
                <option value="팀장(SM)">팀장(SM)</option>
                <option value="주임">주임</option>
                <option value="지점장(RM)">지점장(RM)</option>
                <option value="대리">대리</option>
                <option value="본부장(BM)">본부장(BM)</option>
                <option value="실장">실장</option>
                <option value="이사">이사</option>
                <option value="대표이사">대표이사</option>
              </select>
            </div>
            <div className="flex-1 min-w-64">
              <input
                type="text"
                placeholder="이름, 이메일, 소속 팀장/본부로 검색..."
                className="w-full bg-white border-0 rounded-lg px-4 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <button
              onClick={() => router.push("/admin/users/create")}
              className="px-6 py-2 rounded-lg transition-all font-semibold shadow-sm bg-blue-500 text-white hover:bg-green-600"
            >
              새 사용자 생성
            </button>
            <button
              onClick={handleBulkDelete}
              disabled={selectedItems.length === 0}
              className={`px-6 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                selectedItems.length === 0
                  ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                  : "bg-red-500 text-white hover:bg-red-600"
              }`}
            >
              선택 삭제 ({selectedItems.length})
            </button>
            <button
              onClick={handleExcelDownload}
              disabled={filteredUsersData.length === 0}
              className={`px-6 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                filteredUsersData.length === 0
                  ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                  : "bg-blue-500 text-white hover:bg-blue-600"
              }`}
            >
              엑셀 다운로드
            </button>
          </div>
          <div className="mt-4 text-sm text-gray-600">
            총 {filteredUsersData.length}명의 회원이 있습니다.
          </div>
        </div>

        {/* 회원 목록 */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          {isLoadingData ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
              <span className="ml-2 text-gray-600">로딩 중...</span>
            </div>
          ) : filteredUsersData.length === 0 ? (
            <div className="text-center py-12">
              <div className="text-gray-400 text-4xl mb-4">👥</div>
              <h3 className="text-lg font-medium text-gray-900 mb-2">
                등록된 회원이 없습니다
              </h3>
              <p className="text-gray-500">필터 조건을 확인해보세요.</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-4 text-left">
                        <input
                          type="checkbox"
                          checked={selectAll}
                          onChange={handleSelectAll}
                          className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                      </th>
                      <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        이름/이메일
                      </th>
                      <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        소속 팀장/본부
                      </th>
                      <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        직급
                      </th>
                      <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        권한
                      </th>
                      <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        입사일
                      </th>
                      <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        가입일
                      </th>
                      <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        상태
                      </th>
                      <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        액션
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {paginatedData.map((item) => (
                      <tr key={item.id} className="hover:bg-gray-50">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={selectedItems.includes(item.id)}
                            onChange={() => handleSelectItem(item.id)}
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <div className="font-medium">
                            {highlightSearchTerm(item.name, searchTerm)}
                          </div>
                          <div className="text-gray-500">
                            {highlightSearchTerm(item.email, searchTerm)}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <div className="font-medium">
                            {highlightSearchTerm(
                              getUserAffiliation(item),
                              searchTerm
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {highlightSearchTerm(
                            item.position_name || "미지정",
                            searchTerm
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex flex-col gap-1">
                            {item.is_super_admin && (
                              <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-purple-100 text-purple-800">
                                어드민
                              </span>
                            )}
                            {item.is_admin && !item.is_super_admin && (
                              <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-800">
                                관리자
                              </span>
                            )}
                            {!item.is_admin && !item.is_super_admin && (
                              <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-gray-100 text-gray-800">
                                일반 사용자
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {item.hire_date || "-"}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {item.created_at}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-800">
                            활성
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                          <div className="flex space-x-2">
                            <button
                              onClick={() => {
                                setSelectedUserProfile(item);
                                setShowProfileModal(true);
                              }}
                              className="text-green-600 hover:text-green-900 transition-colors"
                              title="상세정보"
                            >
                              <svg
                                className="w-4 h-4"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                                />
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                                />
                              </svg>
                            </button>
                            <button
                              onClick={() => handleViewPassword(item.id)}
                              className="text-purple-600 hover:text-purple-900 transition-colors"
                              title="비밀번호 보기"
                            >
                              <svg
                                className="w-4 h-4"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                                />
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                                />
                              </svg>
                            </button>
                            <button
                              onClick={() =>
                                router.push(`/admin/users/${item.id}/edit`)
                              }
                              className="text-blue-600 hover:text-blue-900 transition-colors"
                              title="수정"
                            >
                              <svg
                                className="w-4 h-4"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                                />
                              </svg>
                            </button>
                            <button
                              onClick={() => handleDeleteUser(item.id)}
                              className="text-red-600 hover:text-red-900 transition-colors"
                              title="삭제"
                            >
                              <svg
                                className="w-4 h-4"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                />
                              </svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* 페이지네이션 */}
              <div className="bg-white px-4 py-3 border-t border-gray-200">
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  totalCount={filteredUsersData.length}
                  pageSize={pageSize}
                  onPageChange={handlePageChange}
                  onPageSizeChange={handlePageSizeChange}
                  pageSizeOptions={[10, 20, 50, 100]}
                  showPageSizeSelector={true}
                />
              </div>
            </>
          )}
        </div>

        {/* 삭제 확인 모달 */}
        {showDeleteModal && (
          <div className="fixed inset-0 bg-[#11182787] bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
              <div className="flex items-center mb-4">
                <div className="mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-red-100">
                  <svg
                    className="h-6 w-6 text-red-600"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z"
                    />
                  </svg>
                </div>
              </div>
              <div className="text-center">
                <h3 className="text-lg font-medium text-gray-900 mb-2">
                  사용자 삭제 확인
                </h3>
                <p className="text-sm text-gray-500 mb-6">
                  {Array.isArray(deleteTarget)
                    ? `선택된 ${deleteTarget.length}명의 사용자를 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`
                    : "이 사용자를 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다."}
                </p>
                <div className="flex space-x-3">
                  <button
                    onClick={cancelDelete}
                    disabled={isDeleting}
                    className="flex-1 px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
                  >
                    취소
                  </button>
                  <button
                    onClick={confirmDelete}
                    disabled={isDeleting}
                    className="flex-1 px-4 py-2 border border-transparent rounded-md text-sm font-medium text-white bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 disabled:opacity-50"
                  >
                    {isDeleting ? "삭제 중..." : "삭제"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 프로필 상세 정보 모달 */}
        {showProfileModal && selectedUserProfile && (
          <div className="fixed inset-0 bg-[#00000070] bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-gray-900">
                  {selectedUserProfile.name}님의 상세 정보
                </h3>
                <button
                  onClick={() => {
                    setShowProfileModal(false);
                    setSelectedUserProfile(null);
                  }}
                  className="text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <svg
                    className="w-6 h-6"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </div>

              <div className="space-y-4">
                {/* 기본 정보 */}
                <div className="border-b pb-4">
                  <h4 className="text-lg font-semibold text-gray-900 mb-3">기본 정보</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-sm font-medium text-gray-500">이름</label>
                      <p className="text-gray-900">{selectedUserProfile.name}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-500">이메일</label>
                      <p className="text-gray-900">{selectedUserProfile.email}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-500">지점</label>
                      <p className="text-gray-900">{selectedUserProfile.branch || "-"}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-500">팀</label>
                      <p className="text-gray-900">{selectedUserProfile.team || "-"}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-500">직급</label>
                      <p className="text-gray-900">{selectedUserProfile.position_name || "미지정"}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-500">입사일</label>
                      <p className="text-gray-900">{selectedUserProfile.hire_date || "-"}</p>
                    </div>
                  </div>
                </div>

                {/* 인사카드 정보 */}
                <div className="border-b pb-4">
                  <h4 className="text-lg font-semibold text-gray-900 mb-3">인사카드 정보</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-sm font-medium text-gray-500">은행</label>
                      <p className="text-gray-900">{selectedUserProfile.bank || "-"}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-500">계좌번호</label>
                      <p className="text-gray-900">{selectedUserProfile.bank_account || "-"}</p>
                    </div>
                    <div className="col-span-2">
                      <label className="text-sm font-medium text-gray-500">연락처</label>
                      <p className="text-gray-900">{selectedUserProfile.contact || "-"}</p>
                    </div>
                    <div className="col-span-2">
                      <label className="text-sm font-medium text-gray-500">주소</label>
                      <p className="text-gray-900">
                        {selectedUserProfile.address || "-"}
                        {selectedUserProfile.detail_address ? ` ${selectedUserProfile.detail_address}` : ""}
                      </p>
                    </div>
                    <div className="col-span-2">
                      <label className="text-sm font-medium text-gray-500">주민번호</label>
                      <p className="text-gray-900">
                        {selectedUserProfile.resident_number_raw || selectedUserProfile.resident_number || "-"}
                      </p>
                      {selectedUserProfile.resident_number_raw && selectedUserProfile.resident_number && (
                        <p className="text-xs text-gray-400 mt-1">
                          (표시용: {selectedUserProfile.resident_number})
                        </p>
                      )}
                    </div>
                    {/* 등본 다운로드 */}
                    <div className="col-span-2">
                      <label className="text-sm font-medium text-gray-500">주민등록등본</label>
                      {selectedUserProfile.resident_certificate ? (
                        <div className="mt-2">
                          <button
                            onClick={async () => {
                              if (!selectedUserProfile.resident_certificate) return;
                              
                              try {
                                // URL에서 파일 경로 추출
                                const url = new URL(selectedUserProfile.resident_certificate);
                                const pathMatch = url.pathname.match(/\/storage\/v1\/object\/public\/user-documents\/(.+)/);
                                const filePath = pathMatch ? pathMatch[1] : selectedUserProfile.resident_certificate.split('/').pop() || '';
                                
                                if (!filePath) {
                                  throw new Error('파일 경로를 찾을 수 없습니다.');
                                }
                                
                                // 파일명 추출
                                const fileName = filePath.split('/').pop() || '등본.pdf';
                                
                                // 다운로드 API 호출
                                const response = await fetch(
                                  `/api/user-documents/download?path=${encodeURIComponent(filePath)}&name=${encodeURIComponent(fileName)}`
                                );
                                
                                if (!response.ok) {
                                  throw new Error('다운로드 실패');
                                }
                                
                                const blob = await response.blob();
                                const downloadUrl = window.URL.createObjectURL(blob);
                                const link = document.createElement('a');
                                link.href = downloadUrl;
                                link.download = fileName;
                                document.body.appendChild(link);
                                link.click();
                                document.body.removeChild(link);
                                window.URL.revokeObjectURL(downloadUrl);
                              } catch (error) {
                                logger.error("등본 다운로드 오류:", error);
                                alert("등본 다운로드 중 오류가 발생했습니다.");
                              }
                            }}
                            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                            등본 다운로드
                          </button>
                        </div>
                      ) : (
                        <p className="text-gray-400 text-sm mt-1">등록된 등본이 없습니다.</p>
                      )}
                    </div>
                    {/* 통장사본 다운로드 */}
                    <div className="col-span-2">
                      <label className="text-sm font-medium text-gray-500">통장사본</label>
                      {selectedUserProfile.bank_statement ? (
                        <div className="mt-2">
                          <button
                            onClick={async () => {
                              if (!selectedUserProfile.bank_statement) return;
                              
                              try {
                                // URL에서 파일 경로 추출
                                const url = new URL(selectedUserProfile.bank_statement);
                                const pathMatch = url.pathname.match(/\/storage\/v1\/object\/public\/user-documents\/(.+)/);
                                const filePath = pathMatch ? pathMatch[1] : selectedUserProfile.bank_statement.split('/').pop() || '';
                                
                                if (!filePath) {
                                  throw new Error('파일 경로를 찾을 수 없습니다.');
                                }
                                
                                // 파일명 추출
                                const fileName = filePath.split('/').pop() || '통장사본.pdf';
                                
                                // 다운로드 API 호출
                                const response = await fetch(
                                  `/api/user-documents/download?path=${encodeURIComponent(filePath)}&name=${encodeURIComponent(fileName)}`
                                );
                                
                                if (!response.ok) {
                                  throw new Error('다운로드 실패');
                                }
                                
                                const blob = await response.blob();
                                const downloadUrl = window.URL.createObjectURL(blob);
                                const link = document.createElement('a');
                                link.href = downloadUrl;
                                link.download = fileName;
                                document.body.appendChild(link);
                                link.click();
                                document.body.removeChild(link);
                                window.URL.revokeObjectURL(downloadUrl);
                              } catch (error) {
                                logger.error("통장사본 다운로드 오류:", error);
                                alert("통장사본 다운로드 중 오류가 발생했습니다.");
                              }
                            }}
                            className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                            통장사본 다운로드
                          </button>
                        </div>
                      ) : (
                        <p className="text-gray-400 text-sm mt-1">등록된 통장사본이 없습니다.</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* 시스템 정보 */}
                <div>
                  <h4 className="text-lg font-semibold text-gray-900 mb-3">시스템 정보</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-sm font-medium text-gray-500">권한</label>
                      <div className="flex flex-wrap gap-2 mt-1">
                        {selectedUserProfile.is_super_admin && (
                          <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-purple-100 text-purple-800">
                            어드민
                          </span>
                        )}
                        {selectedUserProfile.is_admin && !selectedUserProfile.is_super_admin && (
                          <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-800">
                            관리자
                          </span>
                        )}
                        {!selectedUserProfile.is_admin && !selectedUserProfile.is_super_admin && (
                          <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-gray-100 text-gray-800">
                            일반 사용자
                          </span>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-500">가입일</label>
                      <p className="text-gray-900">{selectedUserProfile.created_at}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-500">수정일</label>
                      <p className="text-gray-900">{selectedUserProfile.updated_at}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  onClick={() => {
                    setShowProfileModal(false);
                    setSelectedUserProfile(null);
                  }}
                  className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition-colors"
                >
                  닫기
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 비밀번호 보기 모달 */}
        {showPasswordModal && (
          <div className="fixed inset-0 bg-[#00000070] bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-gray-900">
                  비밀번호 조회
                </h3>
                <button
                  onClick={() => {
                    setShowPasswordModal(false);
                    setSelectedUserId(null);
                    setSelectedUserName(null);
                    setUserPassword(null);
                    setPasswordError(null);
                  }}
                  className="text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <svg
                    className="w-6 h-6"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium text-gray-500">사용자</label>
                  <p className="text-gray-900 font-semibold">{selectedUserName}</p>
                </div>

                {isLoadingPassword ? (
                  <div className="flex items-center justify-center py-8">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                  </div>
                ) : passwordError ? (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                    <p className="text-red-800 text-sm">{passwordError}</p>
                    <p className="text-red-600 text-xs mt-2">
                      SHA256 해시 방식으로 저장된 비밀번호는 복호화할 수 없습니다.
                    </p>
                  </div>
                ) : userPassword ? (
                  <div>
                    <label className="text-sm font-medium text-gray-500 mb-2 block">비밀번호</label>
                    <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                      <p className="text-gray-900 font-mono text-lg select-all">{userPassword}</p>
                    </div>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(userPassword);
                        alert("비밀번호가 클립보드에 복사되었습니다.");
                      }}
                      className="mt-3 w-full bg-blue-500 hover:bg-blue-600 text-white font-semibold py-2 px-4 rounded-lg transition-colors"
                    >
                      비밀번호 복사
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  onClick={() => {
                    setShowPasswordModal(false);
                    setSelectedUserId(null);
                    setSelectedUserName(null);
                    setUserPassword(null);
                    setPasswordError(null);
                  }}
                  className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-800 rounded-lg transition-colors"
                >
                  닫기
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
