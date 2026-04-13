"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState, use } from "react";
import { supabase } from "@/lib/supabase";

interface Position {
  id: number;
  name: string;
  level: number;
  description: string;
}

export default function EditUserPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const resolvedParams = use(params);
  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const [formData, setFormData] = useState({
    email: "",
    name: "",
    branch: "",
    team: "",
    position_id: 1,
    is_super_admin: false,
  });

  // 팀이 없는 본부들
  const branchesWithoutTeams = ["브랜드마케팅본부", "경영지원본부"];

  // 슈퍼 어드민 권한 체크
  useEffect(() => {
    if (!isLoading && (!user || !user.is_super_admin)) {
      router.push("/");
    }
  }, [user, isLoading, router]);

  // 사용자 정보 및 직급 목록 가져오기
  useEffect(() => {
    if (user && user.is_super_admin) {
      fetchUserData();
      fetchPositions();
    }
  }, [user, resolvedParams.id]);

  const fetchUserData = async () => {
    try {
      setLoading(true);

      // 사용자 기본 정보 가져오기
      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("*")
        .eq("id", resolvedParams.id)
        .single();

      if (userError) {
        logger.error("사용자 정보 조회 오류:", userError);
        setError("사용자 정보를 찾을 수 없습니다.");
        return;
      }

      setFormData({
        email: userData.email || "",
        name: userData.name || "",
        branch: userData.branch || "",
        team: userData.team || "",
        position_id: userData.position_id || 1,
        is_super_admin: userData.is_super_admin || false,
      });
    } catch (error) {
      logger.error("사용자 정보 조회 오류:", error);
      setError("사용자 정보를 가져오는 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const fetchPositions = async () => {
    try {
      logger.log("직급 목록 조회 시작 (수정 페이지)");

      const { data, error } = await supabase
        .from("positions")
        .select("*")
        .eq("is_active", true)
        .order("level", { ascending: true });

      logger.log("직급 조회 결과:", { data, error });

      if (error) {
        logger.error("직급 목록 조회 오류:", error);
        setError("직급 목록을 불러올 수 없습니다: " + error.message);
        return;
      }

      if (!data) {
        logger.error("직급 데이터가 null입니다");
        setError("직급 데이터를 불러올 수 없습니다");
        return;
      }

      logger.log("직급 목록 조회 성공:", data);
      setPositions(data);
    } catch (error) {
      logger.error("직급 목록 조회 오류:", error);
      setError("직급 목록 조회 중 오류가 발생했습니다: " + error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    setLoading(true);

    try {
      // 사용자 기본 정보 업데이트
      const { error: userError } = await supabase
        .from("users")
        .update({
          email: formData.email,
          name: formData.name,
          branch: formData.branch,
          team: branchesWithoutTeams.includes(formData.branch)
            ? ""
            : formData.team,
          position_id: formData.position_id,
          is_super_admin: formData.is_super_admin,
        })
        .eq("id", resolvedParams.id);

      if (userError) {
        throw userError;
      }

      setSuccess(true);

      // 2초 후 사용자 목록으로 이동
      setTimeout(() => {
        router.push("/admin/users");
      }, 2000);
    } catch (error) {
      logger.error("사용자 정보 업데이트 오류:", error);
      setError("사용자 정보 업데이트 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.target;

    if (type === "checkbox") {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData((prev) => ({
        ...prev,
        [name]: checked,
      }));
    } else {
      // 지점이 변경되면 팀 초기화
      if (name === "branch") {
        setFormData((prev) => ({
          ...prev,
          branch: value,
          team: branchesWithoutTeams.includes(value) ? "" : prev.team,
        }));
      } else {
        setFormData((prev) => ({
          ...prev,
          [name]: name === "position_id" ? parseInt(value) : value,
        }));
      }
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
      <div className="max-w-4xl mx-auto">
        {/* 헤더 */}
        <div className="mb-8">
          <button
            onClick={() => router.push("/admin/users")}
            className="flex items-center text-gray-600 hover:text-gray-900 mb-4"
          >
            <svg
              className="w-5 h-5 mr-2"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 19l-7-7 7-7"
              />
            </svg>
            사용자 목록으로 돌아가기
          </button>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            사용자 정보 수정
          </h1>
          <p className="text-gray-600">사용자 정보를 수정합니다.</p>
        </div>

        {/* 성공 메시지 */}
        {success && (
          <div className="mb-6 bg-green-50 border border-green-200 rounded-lg p-4">
            <div className="flex">
              <div className="flex-shrink-0">
                <svg
                  className="h-5 w-5 text-green-400"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                    clipRule="evenodd"
                  />
                </svg>
              </div>
              <div className="ml-3">
                <h3 className="text-sm font-medium text-green-800">
                  사용자 정보 수정 완료
                </h3>
                <div className="mt-2 text-sm text-green-700">
                  <p>
                    사용자 정보가 성공적으로 수정되었습니다. 잠시 후 사용자
                    목록으로 이동합니다.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 폼 */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <form onSubmit={handleSubmit} className="p-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* 이메일 */}
              <div className="md:col-span-2">
                <label
                  htmlFor="email"
                  className="block text-sm font-medium text-gray-700 mb-2"
                >
                  이메일 *
                </label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  value={formData.email}
                  onChange={handleInputChange}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                  placeholder="user@example.com"
                  required
                />
              </div>

              {/* 이름 */}
              <div>
                <label
                  htmlFor="name"
                  className="block text-sm font-medium text-gray-700 mb-2"
                >
                  이름 *
                </label>
                <input
                  type="text"
                  id="name"
                  name="name"
                  value={formData.name}
                  onChange={handleInputChange}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                  placeholder="홍길동"
                  required
                />
              </div>

              {/* 직급 */}
              <div>
                <label
                  htmlFor="position_id"
                  className="block text-sm font-medium text-gray-700 mb-2"
                >
                  직급 *
                </label>
                <select
                  id="position_id"
                  name="position_id"
                  value={formData.position_id}
                  onChange={handleInputChange}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                  required
                >
                  {positions.map((position) => (
                    <option key={position.id} value={position.id}>
                      {position.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 지점 필드 숨김 - 나중에 필요시 주석 해제
              <div>
                <label
                  htmlFor="branch"
                  className="block text-sm font-medium text-gray-700 mb-2"
                >
                  지점 *
                </label>
                <select
                  id="branch"
                  name="branch"
                  value={formData.branch}
                  onChange={handleInputChange}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                  required
                >
                  <option value="">지점을 선택하세요</option>
                  <option value="브랜드마케팅본부">브랜드마케팅본부</option>
                  <option value="경영지원본부">경영지원본부</option>
                  <option value="AIO지점">AIO지점</option>
                  <option value="위드업지점">위드업지점</option>
                </select>
              </div>
              */}

              {/* 팀 */}
              <div>
                <label
                  htmlFor="team"
                  className="block text-sm font-medium text-gray-700 mb-2"
                >
                  팀 {branchesWithoutTeams.includes(formData.branch) ? "" : "*"}
                </label>
                <select
                  id="team"
                  name="team"
                  value={formData.team}
                  onChange={handleInputChange}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                  required={!branchesWithoutTeams.includes(formData.branch)}
                  disabled={branchesWithoutTeams.includes(formData.branch)}
                >
                  <option value="">
                    {branchesWithoutTeams.includes(formData.branch)
                      ? "팀 없음"
                      : "팀을 선택하세요"}
                  </option>
                  <option value="본사">본사</option>
                  <option value="프리랜서">프리랜서</option>
                  <option value="1팀">1팀</option>
                  <option value="2팀">2팀</option>
                  <option value="3팀">3팀</option>
                  <option value="4팀">4팀</option>
                </select>
                {branchesWithoutTeams.includes(formData.branch) && (
                  <p className="mt-1 text-xs text-gray-500">
                    본부 소속은 팀이 없습니다.
                  </p>
                )}
              </div>

              {/* 권한 설정 */}
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-4">
                  권한 설정
                </label>
                <div className="space-y-3">
                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      name="is_super_admin"
                      checked={formData.is_super_admin}
                      onChange={handleInputChange}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="ml-2 text-sm text-gray-700">
                      슈퍼 어드민 권한
                    </span>
                  </label>
                </div>
              </div>
            </div>

            {/* 오류 메시지 */}
            {error && (
              <div className="mt-6 bg-red-50 border border-red-200 rounded-lg p-4">
                <div className="flex">
                  <div className="flex-shrink-0">
                    <svg
                      className="h-5 w-5 text-red-400"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                    >
                      <path
                        fillRule="evenodd"
                        d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </div>
                  <div className="ml-3">
                    <h3 className="text-sm font-medium text-red-800">
                      오류 발생
                    </h3>
                    <div className="mt-2 text-sm text-red-700">
                      <p>{error}</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 버튼 */}
            <div className="mt-8 flex justify-end space-x-4">
              <button
                type="button"
                onClick={() => router.push("/admin/users")}
                className="px-6 py-3 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={loading}
                className={`px-6 py-3 rounded-lg font-medium transition-colors ${
                  loading
                    ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                    : "bg-blue-600 text-white hover:bg-blue-700"
                }`}
              >
                {loading ? "수정 중..." : "사용자 수정"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
