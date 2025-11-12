"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useMemo } from "react";
import Header from "@/components/Navigation";
import { supabase } from "@/lib/supabase";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import { User } from "@/types/user";
import { PermissionType } from "@/lib/permission";
import { getTeamLeader } from "@/constants/teamAffiliations";
import styles from "./page.module.css";

interface UserPermission {
  id: string;
  user_id: string;
  permission_type: PermissionType;
  team_id?: string | null;
  accessible_team_ids?: string[];
  accessible_user_ids?: string[];
  created_at: string;
  updated_at: string;
}

interface Team {
  id: string;
  name: string;
  branch_id?: string | null;
  leader_id?: string | null;
  description?: string;
  parent_team_id?: string | null;
  team_path?: string;
  team_level?: number;
  is_active?: boolean;
  created_at: string;
  updated_at: string;
}

export default function AdminPermissionsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  
  const [users, setUsers] = useState<User[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [userPermissions, setUserPermissions] = useState<UserPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingPermission, setEditingPermission] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [newTeam, setNewTeam] = useState({
    name: "",
    branch_id: "",
    description: "",
    parent_team_id: "",
  });
  const [accessibleUsersMap, setAccessibleUsersMap] = useState<Record<string, string[]>>({});
  
  // 새 권한 추가 폼 데이터
  const [newPermission, setNewPermission] = useState({
    user_id: "",
    permission_type: "employee" as PermissionType,
    team_id: "",
    accessible_team_ids: [] as string[],
    accessible_user_ids: [] as string[],
  });

  // 권한 타입 옵션
  const permissionTypes: { value: PermissionType; label: string; description: string }[] = [
    { value: "master_admin", label: "마스터 어드민", description: "모든 데이터 조회 및 관리 권한" },
    { value: "branch_manager", label: "본부장", description: "본부 전체 데이터 조회 권한 (모든 팀 데이터 조회 가능)" },
    { value: "team_leader", label: "팀장", description: "소속 팀 데이터만 조회 권한 (독립된 팀)" },
    { value: "sub_team_leader", label: "하위 팀장", description: "소속 팀 데이터만 조회 권한 (독립된 팀)" },
    { value: "employee", label: "직원", description: "본인 데이터만 조회 권한" },
    { value: "freelancer", label: "프리랜서", description: "본인 데이터만 조회 권한" },
  ];

  // 인증 상태 확인
  useEffect(() => {
    if (isLoading) return;
    
    if (!user || !user.is_super_admin) {
      router.push("/");
      return;
    }
  }, [user, isLoading, router]);

  // 데이터 로드
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      
      // 사용자 목록 로드
      const { data: usersData, error: usersError } = await supabase
        .from("users")
        .select("*")
        .order("name");

      if (usersError) {
        logger.error("사용자 목록 로드 오류:", usersError);
        return;
      }

      setUsers(usersData || []);

      // 지점 목록 로드
      const { data: branchesData, error: branchesError } = await supabase
        .from("branches")
        .select("*")
        .order("name");

      if (branchesError) {
        logger.error("지점 목록 로드 오류:", branchesError);
      } else {
        logger.log("지점 데이터 로드됨:", branchesData);
        setBranches(branchesData || []);
      }

      // 팀 목록 로드
      const { data: teamsData, error: teamsError } = await supabase
        .from("teams")
        .select("*")
        .order("name");

      if (teamsError) {
        logger.error("팀 목록 로드 오류:", teamsError);
      } else {
        setTeams(teamsData || []);
      }

      // 사용자 권한 로드
      const { data: permissionsData, error: permissionsError } = await supabase
        .from("user_permissions")
        .select("*")
        .order("created_at", { ascending: false });

      if (permissionsError) {
        logger.error("사용자 권한 로드 오류:", permissionsError);
        // 오류가 있어도 빈 배열로 설정
        setUserPermissions([]);
      } else {
        setUserPermissions(permissionsData || []);
      }

    } catch (error) {
      logger.error("데이터 로드 오류:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.is_super_admin) {
      loadData();
    }
  }, [user, loadData]);

  useEffect(() => {
    const map: Record<string, string[]> = {};
    userPermissions.forEach(permission => {
      map[permission.user_id] = permission.accessible_user_ids || [];
    });
    setAccessibleUsersMap(map);
  }, [userPermissions]);

  const permissionTypeLookup = useMemo<Record<string, PermissionType>>(() => {
    const map: Record<string, PermissionType> = {};
    userPermissions.forEach(permission => {
      map[permission.user_id] = permission.permission_type;
    });
    users.forEach(userItem => {
      if (map[userItem.id]) {
        return;
      }
      if (userItem.is_super_admin) {
        map[userItem.id] = "master_admin";
      } else if (userItem.is_admin) {
        map[userItem.id] = "branch_manager";
      } else if (userItem.team && userItem.team.trim() !== "") {
        map[userItem.id] = "team_leader";
      } else {
        map[userItem.id] = "employee";
      }
    });
    return map;
  }, [userPermissions, users]);

  // 권한 업데이트
  const updatePermission = async (
    userId: string,
    options: {
      permission_type?: PermissionType;
      team_id?: string | null;
      accessible_user_ids?: string[];
    } = {},
    meta: {
      silent?: boolean;
      skipReload?: boolean;
    } = {}
  ) => {
    const { silent = false, skipReload = false } = meta;
    try {
      const now = new Date().toISOString();

      // user_permissions 테이블에 권한 정보 저장/업데이트
      const { data: existingPermission } = await supabase
        .from("user_permissions")
        .select("*")
        .eq("user_id", userId)
        .single();

      const permissionData = {
        user_id: userId,
        permission_type:
          options.permission_type ??
          existingPermission?.permission_type ??
          ("employee" as PermissionType),
        team_id:
          options.team_id !== undefined
            ? options.team_id
            : existingPermission?.team_id ?? null,
        accessible_user_ids:
          options.accessible_user_ids !== undefined
            ? options.accessible_user_ids
            : existingPermission?.accessible_user_ids ?? [],
        accessible_team_ids: existingPermission?.accessible_team_ids ?? [],
        updated_at: now,
      };

      let error;
      if (existingPermission) {
        // 기존 권한 업데이트
        const { error: updateError } = await supabase
          .from("user_permissions")
          .update(permissionData)
          .eq("user_id", userId);
        error = updateError;
      } else {
        // 새 권한 생성
        const { error: insertError } = await supabase
          .from("user_permissions")
          .insert({
            ...permissionData,
            created_at: now,
          });
        error = insertError;
      }

      if (error) {
        logger.error("권한 업데이트 오류:", error);
        alert("권한 업데이트에 실패했습니다.");
        return;
      }

      // users 테이블도 함께 업데이트 (기존 호환성 유지)
      const updates: any = {
        updated_at: now,
      };

      if (permissionData.permission_type === "master_admin") {
        updates.is_super_admin = true;
        updates.is_admin = false;
      } else if (permissionData.permission_type === "branch_manager") {
        updates.is_super_admin = false;
        updates.is_admin = true;
      } else {
        updates.is_super_admin = false;
        updates.is_admin = false;
      }

      // 팀 정보 업데이트 (권한 타입에 관계없이)
      if (permissionData.team_id) {
        updates.team = permissionData.team_id;
      }

      await supabase
        .from("users")
        .update(updates)
        .eq("id", userId);

      // 팀이 변경된 경우 고객 데이터의 팀 정보도 업데이트
      if (permissionData.team_id) {
        const userInfo = getUserInfo(userId);
        if (userInfo?.name) {
          await supabase
            .from("customers")
            .update({ team: permissionData.team_id })
            .eq("manager", userInfo.name);
        }
      }

      if (!silent && options.permission_type !== undefined) {
        alert("권한이 성공적으로 업데이트되었습니다.");
      }
      if (!silent) {
        setEditingPermission(null);
      }
      if (!skipReload) {
        loadData();
      }
    } catch (error) {
      logger.error("권한 업데이트 오류:", error);
      if (!silent) {
        alert("권한 업데이트 중 오류가 발생했습니다.");
      }
    }
  };

  // 권한 삭제
  const deletePermission = async (userId: string) => {
    if (!confirm("정말로 이 사용자의 권한을 제거하시겠습니까?")) {
      return;
    }

    try {
      // user_permissions 테이블에서 권한 삭제
      const { error: permissionError } = await supabase
        .from("user_permissions")
        .delete()
        .eq("user_id", userId);

      if (permissionError) {
        logger.error("권한 삭제 오류:", permissionError);
        alert("권한 삭제에 실패했습니다.");
        return;
      }

      // users 테이블도 함께 업데이트 (기존 호환성 유지)
      const { error: userError } = await supabase
        .from("users")
        .update({
          is_super_admin: false,
          is_admin: false,
          team: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", userId);

      if (userError) {
        logger.error("사용자 정보 업데이트 오류:", userError);
      }

      alert("권한이 성공적으로 제거되었습니다.");
      loadData();
    } catch (error) {
      logger.error("권한 삭제 오류:", error);
      alert("권한 삭제 중 오류가 발생했습니다.");
    }
  };

  // 사용자 정보 가져오기
  const getUserInfo = (userId: string) => {
    return users.find(u => u.id === userId);
  };

  const getLeaderInfo = (userId: string) => {
    const leaderPermission = userPermissions.find(
      permission =>
        (permission.permission_type === "branch_manager" || permission.permission_type === "team_leader") &&
        (permission.accessible_user_ids || []).includes(userId)
    );
    if (!leaderPermission) {
      return null;
    }
    return getUserInfo(leaderPermission.user_id) || null;
  };

  // 팀 정보 가져오기
  const getTeamInfo = (teamName: string) => {
    return teams.find(t => t.name === teamName);
  };

  const getSubordinateOptions = useCallback((leaderPermission: UserPermission) => {
    const leaderInfo = users.find(u => u.id === leaderPermission.user_id);
    if (!leaderInfo) {
      return [];
    }
    const selectedIds = new Set(accessibleUsersMap[leaderPermission.user_id] || []);
    return users.filter(candidate => {
      if (candidate.id === leaderPermission.user_id) {
        return false;
      }

      if (selectedIds.has(candidate.id)) {
        return true;
      }

      const targetPermission = permissionTypeLookup[candidate.id] ?? "employee";

      switch (leaderPermission.permission_type) {
        case "master_admin":
          return true;
        case "branch_manager": {
          if (!leaderInfo.branch || leaderInfo.branch.trim() === "") {
            return true;
          }
          return (
            candidate.branch === leaderInfo.branch ||
            !candidate.branch ||
            targetPermission === "freelancer"
          );
        }
        case "team_leader":
        case "sub_team_leader": {
          if (!leaderInfo.branch || leaderInfo.branch.trim() === "") {
            return true;
          }
          return (
            candidate.branch === leaderInfo.branch ||
            targetPermission === "freelancer"
          );
        }
        default:
          return false;
      }
    });
  }, [users, accessibleUsersMap, permissionTypeLookup]);

  const handleAccessibleUserToggle = async (
    leaderId: string,
    memberId: string,
    checked: boolean
  ) => {
    const current = new Set(accessibleUsersMap[leaderId] || []);
    if (checked) {
      current.add(memberId);
    } else {
      current.delete(memberId);
    }
    const next = Array.from(current);
    setAccessibleUsersMap((prev) => ({
      ...prev,
      [leaderId]: next,
    }));
    await updatePermission(leaderId, { accessible_user_ids: next }, { silent: true, skipReload: true });
  };

  const handleBulkAccessibleToggle = async (
    leaderId: string,
    memberIds: string[],
    checked: boolean
  ) => {
    const current = new Set(accessibleUsersMap[leaderId] || []);
    memberIds.forEach(id => {
      if (checked) {
        current.add(id);
      } else {
        current.delete(id);
      }
    });
    const next = Array.from(current);
    setAccessibleUsersMap((prev) => ({
      ...prev,
      [leaderId]: next,
    }));
    await updatePermission(leaderId, { accessible_user_ids: next }, { silent: true, skipReload: true });
  };

  const handleNewPermissionAccessibleToggle = (memberId: string, checked: boolean) => {
    setNewPermission(prev => {
      const current = new Set(prev.accessible_user_ids || []);
      if (checked) {
        current.add(memberId);
      } else {
        current.delete(memberId);
      }
      return {
        ...prev,
        accessible_user_ids: Array.from(current),
      };
    });
  };

  // 지점 이름 가져오기
  const getBranchName = (branchId: string | null | undefined) => {
    if (!branchId) return "미지정";
    
    // 하드코딩된 지점 매핑 (임시)
    const branchMapping: { [key: string]: string } = {
      '39ae9561-92a5-44d1-9593-32e866839647': 'AIO지점',
      '29b48feb-e020-43d8-92ed-b94f2c3661b2': '에듀바이저스'
    };
    
    if (branchMapping[branchId]) {
      return branchMapping[branchId];
    }
    
    const branch = branches.find(b => b.id === branchId);
    logger.log(`지점 조회 - branchId: ${branchId}, 찾은 지점:`, branch);
    return branch?.name || "미지정";
  };

  // 검색어에 따른 사용자 필터링
  const filteredUserPermissions = userPermissions.filter(permission => {
    const user = users.find(u => u.id === permission.user_id);
    if (!user) return false;
    
    const searchLower = searchTerm.toLowerCase();
    return (
      user.name.toLowerCase().includes(searchLower) ||
      user.email.toLowerCase().includes(searchLower) ||
      (user.team && user.team.toLowerCase().includes(searchLower)) ||
      permission.permission_type.toLowerCase().includes(searchLower)
    );
  });

  // 팀 생성/수정
  const saveTeam = async () => {
    try {
      if (editingTeam) {
        // 팀 수정
        const { error } = await supabase
          .from("teams")
          .update({
            name: editingTeam.name,
            branch_id: editingTeam.branch_id || null,
            description: editingTeam.description,
            parent_team_id: null, // 독립된 팀이므로 상위 팀 없음
            team_level: 0, // 모든 팀은 동일한 레벨
            team_path: editingTeam.name, // 팀 경로는 팀명과 동일
            updated_at: new Date().toISOString(),
          })
          .eq("id", editingTeam.id);

        if (error) {
          logger.error("팀 수정 오류:", error);
          alert("팀 수정에 실패했습니다.");
          return;
        }
      } else {
        // 팀 생성
        const { error } = await supabase
          .from("teams")
          .insert({
            name: newTeam.name,
            branch_id: newTeam.branch_id || null,
            description: newTeam.description,
            parent_team_id: null, // 독립된 팀이므로 상위 팀 없음
            team_level: 0, // 모든 팀은 동일한 레벨
            team_path: newTeam.name, // 팀 경로는 팀명과 동일
            is_active: true,
          });

        if (error) {
          logger.error("팀 생성 오류:", error);
          alert("팀 생성에 실패했습니다.");
          return;
        }
      }

      alert(editingTeam ? "팀이 성공적으로 수정되었습니다." : "팀이 성공적으로 생성되었습니다.");
      setShowTeamModal(false);
      setEditingTeam(null);
      setNewTeam({
        name: "",
        branch_id: "",
        description: "",
        parent_team_id: "",
      });
      loadData();
    } catch (error) {
      logger.error("팀 저장 오류:", error);
      alert("팀 저장 중 오류가 발생했습니다.");
    }
  };

  // 팀 삭제
  const deleteTeam = async (teamId: string) => {
    if (!confirm("정말로 이 팀을 삭제하시겠습니까? 하위 팀이 있다면 함께 삭제됩니다.")) {
      return;
    }

    try {
      const { error } = await supabase
        .from("teams")
        .delete()
        .eq("id", teamId);

      if (error) {
        logger.error("팀 삭제 오류:", error);
        alert("팀 삭제에 실패했습니다.");
        return;
      }

      alert("팀이 성공적으로 삭제되었습니다.");
      loadData();
    } catch (error) {
      logger.error("팀 삭제 오류:", error);
      alert("팀 삭제 중 오류가 발생했습니다.");
    }
  };

  // 팀 표시용 함수 (독립된 팀 구조)
  const getTeamDisplayName = (team: Team) => {
    return team.name; // 독립된 팀이므로 들여쓰기 없이 팀명만 표시
  };

  const editingPermissionRecord = editingPermission
    ? userPermissions.find(permission => permission.user_id === editingPermission)
    : null;
  const editingUserInfo = editingPermissionRecord
    ? getUserInfo(editingPermissionRecord.user_id)
    : null;
  const editingLeaderInfo = editingPermissionRecord
    ? getLeaderInfo(editingPermissionRecord.user_id)
    : null;
  const editingSubordinateOptions = editingPermissionRecord
    ? getSubordinateOptions(editingPermissionRecord)
    : [];
  const editingSelectedSubordinates = editingPermissionRecord
    ? accessibleUsersMap[editingPermissionRecord.user_id] || []
    : [];
  const editingPermissionInfo = editingPermissionRecord
    ? permissionTypes.find(type => type.value === editingPermissionRecord.permission_type)
    : undefined;

  if (isLoading || loading) {
    return (
      <ThemeWrapper>
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-gray-600">로딩 중...</p>
          </div>
        </div>
      </ThemeWrapper>
    );
  }

  if (!user?.is_super_admin) {
    return (
      <ThemeWrapper>
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-gray-900 mb-4">접근 권한 없음</h1>
            <p className="text-gray-600">이 페이지에 접근할 권한이 없습니다.</p>
          </div>
        </div>
      </ThemeWrapper>
    );
  }

  return (
    <ThemeWrapper>
      <div className="min-h-screen bg-gray-50">
        
        
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* 헤더 */}
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900">권한 관리</h1>
            <p className="mt-2 text-gray-600">
              사용자별 데이터 접근 권한을 관리합니다.
            </p>
          </div>

          {/* 팀 관리 섹션 */}
          <div className="bg-white shadow-sm rounded-lg overflow-hidden mb-8">
            <div className="px-6 py-4 border-b border-gray-200">
              <div className="flex justify-between items-center">
                <h2 className="text-lg font-semibold text-gray-900">팀 구조 관리</h2>
                <button
                  onClick={() => {
                    setEditingTeam(null);
                    setShowTeamModal(true);
                  }}
                  className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                >
                  팀 추가
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      팀명
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      지점
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      팀 타입
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      설명
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      액션
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {teams
                    .sort((a, b) => (a.team_level || 0) - (b.team_level || 0))
                    .map((team) => (
                      <tr key={team.id}>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="text-sm font-medium text-gray-900">
                            {getTeamDisplayName(team)}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {getBranchName(team.branch_id)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          독립 팀
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {team.description || "-"}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                          <div className="flex space-x-2">
                            <button
                              onClick={() => {
                                setEditingTeam(team);
                                setShowTeamModal(true);
                              }}
                              className="text-blue-600 hover:text-blue-900"
                            >
                              편집
                            </button>
                            <button
                              onClick={() => deleteTeam(team.id)}
                              className="text-red-600 hover:text-red-900"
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
          </div>

          {/* 권한 목록 */}
          <div className="bg-white shadow-sm rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200">
              <div className="flex justify-between items-center mb-4">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">사용자 권한 목록</h2>
                  {searchTerm && (
                    <p className="text-sm text-gray-500 mt-1">
                      검색 결과: {filteredUserPermissions.length}명
                    </p>
                  )}
                </div>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  권한 추가
                </button>
              </div>
              
              {/* 검색 필터 */}
              <div className="flex items-center space-x-4">
                <div className="flex-1 max-w-md">
                  <input
                    type="text"
                    placeholder="이름, 이메일, 팀, 권한으로 검색..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm('')}
                    className="px-3 py-2 text-sm text-gray-500 hover:text-gray-700"
                  >
                    초기화
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gradient-to-r from-gray-50 to-gray-100">
                  <tr>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700">
                      사용자
                    </th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700">
                      액션
                    </th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700">
                      권한 타입
                    </th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700">
                      소속 팀장
                    </th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700">
                      설명
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {filteredUserPermissions.map((permission) => {
                    const userInfo = getUserInfo(permission.user_id);
                    const leaderInfo = getLeaderInfo(permission.user_id);
                    const permissionInfo = permissionTypes.find(p => p.value === permission.permission_type);
                    const subordinateOptions = getSubordinateOptions(permission);
                    const selectedSubordinates = accessibleUsersMap[permission.user_id] || [];

                    return (
                      <tr
                        key={permission.id}
                        className={editingPermission === permission.user_id ? "bg-blue-50/40" : undefined}
                      >
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center">
                            <div className="flex-shrink-0 h-12 w-12">
                              <div className="h-12 w-12 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg">
                                <span className="text-lg font-bold text-white">
                                  {userInfo?.name?.charAt(0) || "?"}
                                </span>
                              </div>
                            </div>
                            <div className="ml-4">
                              <div className="text-sm font-semibold text-gray-900">
                                {userInfo?.name || "알 수 없음"}
                              </div>
                              <div className="text-sm text-gray-500">
                                {userInfo?.email || ""}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                          <div className="flex space-x-2">
                            <button
                              onClick={() =>
                                setEditingPermission(
                                  editingPermission === permission.user_id ? null : permission.user_id
                                )
                              }
                              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                                editingPermission === permission.user_id
                                  ? "bg-gray-200 text-gray-700 hover:bg-gray-300"
                                  : "bg-blue-500 text-white hover:bg-blue-600"
                              }`}
                            >
                              {editingPermission === permission.user_id ? "닫기" : "편집"}
                            </button>
                            <button
                              onClick={() => deletePermission(permission.user_id)}
                              className="px-3 py-1.5 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors text-sm font-medium"
                            >
                              삭제
                            </button>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                              permission.permission_type === 'master_admin'
                                ? 'bg-purple-100 text-purple-800'
                                : permission.permission_type === 'branch_manager'
                                ? 'bg-blue-100 text-blue-800'
                                : permission.permission_type === 'team_leader'
                                ? 'bg-green-100 text-green-800'
                                : permission.permission_type === 'sub_team_leader'
                                ? 'bg-orange-100 text-orange-800'
                                : permission.permission_type === 'employee'
                                ? 'bg-gray-100 text-gray-800'
                                : 'bg-yellow-100 text-yellow-800'
                            }`}
                          >
                            {permissionInfo?.label || permission.permission_type}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="text-sm text-gray-900">
                            {leaderInfo?.name || "미지정"}
                          </div>
                          <div className="text-sm text-gray-500">
                            {leaderInfo?.email || "-"}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          <div>{permissionInfo?.description || ""}</div>
                          {(permission.permission_type === 'branch_manager' ||
                            permission.permission_type === 'team_leader' ||
                            permission.permission_type === 'sub_team_leader') && (
                            <div className="mt-1 text-xs text-gray-500">
                              담당 사원:{" "}
                              {selectedSubordinates.length
                                ? selectedSubordinates
                                    .map(id => getUserInfo(id)?.name)
                                    .filter(Boolean)
                                    .join(", ")
                                : "미지정"}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  
                  {filteredUserPermissions.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                        {searchTerm ? '검색 결과가 없습니다.' : '사용자 권한이 없습니다.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

        {editingPermissionRecord && (
          <div className="fixed inset-0 z-40 flex">
            <div
              className="flex-1 bg-black/40"
              onClick={() => setEditingPermission(null)}
            ></div>
            <div className="relative w-full max-w-2xl h-full bg-white shadow-2xl flex flex-col">
              <div className="px-6 py-5 border-b border-gray-200 flex items-start justify-between">
                <div>
                  <div className="text-sm font-medium text-gray-500 uppercase tracking-wide">
                    권한 설정
                  </div>
                  <div className="mt-2">
                    <h2 className="text-xl font-semibold text-gray-900">
                      {editingUserInfo?.name || "알 수 없음"}
                    </h2>
                    <p className="text-sm text-gray-500">
                      {editingUserInfo?.email || "-"}
                    </p>
                    {editingLeaderInfo && (
                      <p className="mt-1 text-xs text-gray-400">
                        소속 팀장: {editingLeaderInfo.name}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => setEditingPermission(null)}
                  className="text-gray-400 hover:text-gray-600 transition-colors"
                  aria-label="권한 설정 창 닫기"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.5}
                    className="w-6 h-6"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8">
                <section>
                  <h3 className="text-sm font-semibold text-gray-800 mb-2">권한 타입</h3>
                  <p className="text-sm text-gray-500 mb-3">
                    권한 변경 시 즉시 적용되며, 필요 시 담당자 권한을 다시 확인해주세요.
                  </p>
                  <select
                    value={editingPermissionRecord.permission_type}
                    onChange={(e) => {
                      const newType = e.target.value as PermissionType;
                      updatePermission(
                        editingPermissionRecord.user_id,
                        { permission_type: newType },
                        { silent: true }
                      );
                    }}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  >
                    {permissionTypes.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                  {editingPermissionInfo?.description && (
                    <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-600">
                      {editingPermissionInfo.description}
                    </div>
                  )}
                </section>

                {(editingPermissionRecord.permission_type === "master_admin" ||
                  editingPermissionRecord.permission_type === "branch_manager" ||
                  editingPermissionRecord.permission_type === "team_leader" ||
                  editingPermissionRecord.permission_type === "sub_team_leader") && (
                  <section>
                    <div className="flex items-start justify-between gap-4 mb-3">
                      <div>
                        <h3 className="text-sm font-semibold text-gray-800">담당 사원 선택</h3>
                        <p className="text-sm text-gray-500 mt-1">
                          선택된 사원의 고객/매출 데이터가 해당 사용자에게 노출됩니다.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 transition-colors"
                          onClick={() =>
                            handleBulkAccessibleToggle(
                              editingPermissionRecord.user_id,
                              editingSubordinateOptions.map((member) => member.id),
                              true
                            )
                          }
                        >
                          전체 선택
                        </button>
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 transition-colors"
                          onClick={() =>
                            handleBulkAccessibleToggle(
                              editingPermissionRecord.user_id,
                              editingSubordinateOptions.map((member) => member.id),
                              false
                            )
                          }
                        >
                          전체 해제
                        </button>
                      </div>
                    </div>

                    <div className="rounded-xl border border-gray-200 shadow-inner overflow-hidden">
                      <div className="flex bg-gray-50 text-xs font-semibold text-gray-500 border-b border-gray-200">
                        <div className="w-16 px-3 py-2">선택</div>
                        <div className="flex-1 px-3 py-2">담당자</div>
                        <div className="w-32 px-3 py-2">소속 팀장</div>
                      </div>
                      <div className="max-h-64 overflow-y-auto divide-y divide-gray-100">
                        {editingSubordinateOptions.map((member) => {
                          const checked = editingSelectedSubordinates.includes(member.id);
                          const leaderName = getTeamLeader(member.name);
                          return (
                            <label
                              key={member.id}
                              className="flex items-center text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                            >
                              <div className="w-16 px-3 py-2">
                                <input
                                  type="checkbox"
                                  className="rounded text-blue-600 focus:ring-blue-500"
                                  checked={checked}
                                  onChange={(e) =>
                                    handleAccessibleUserToggle(
                                      editingPermissionRecord.user_id,
                                      member.id,
                                      e.target.checked
                                    )
                                  }
                                />
                              </div>
                              <div className="flex-1 px-3 py-2">
                                <div className="font-medium text-gray-900">{member.name}</div>
                                {!!member.team && (
                                  <div className="text-xs text-gray-400">팀: {member.team}</div>
                                )}
                              </div>
                              <div className="w-32 px-3 py-2 text-sm text-gray-600">
                                {leaderName || "-"}
                              </div>
                            </label>
                          );
                        })}
                        {editingSubordinateOptions.length === 0 && (
                          <div className="px-3 py-6 text-center text-sm text-gray-400">
                            할당 가능한 사용자가 없습니다.
                          </div>
                        )}
                      </div>
                    </div>

                    <p className="mt-3 text-xs text-gray-500">
                      체크 변경 시 즉시 저장되며, 다른 사용자에게도 적용됩니다.
                    </p>
                  </section>
                )}
              </div>

              <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
                <div className="text-xs text-gray-500">
                  변경 사항은 즉시 저장됩니다. 창을 닫아 작업을 마무리하세요.
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setEditingPermission(null)}
                    className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
                  >
                    완료
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

          {/* 팀 생성/수정 모달 */}
          {showTeamModal && (
            <div className="fixed inset-0 bg-[#00000070] bg-opacity-50 flex items-center justify-center z-50">
              <div className="bg-white rounded-lg p-6 w-full max-w-md">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">
                  {editingTeam ? "팀 수정" : "팀 추가"}
                </h3>
                
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      팀명
                    </label>
                    <input
                      type="text"
                      value={editingTeam?.name || newTeam.name}
                      onChange={(e) => {
                        if (editingTeam) {
                          setEditingTeam({ ...editingTeam, name: e.target.value });
                        } else {
                          setNewTeam({ ...newTeam, name: e.target.value });
                        }
                      }}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2"
                      placeholder="팀명을 입력하세요 (예: 1팀, 2팀, 1-1팀)"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      지점
                    </label>
                    <select
                      value={editingTeam?.branch_id || newTeam.branch_id}
                      onChange={(e) => {
                        if (editingTeam) {
                          setEditingTeam({ ...editingTeam, branch_id: e.target.value });
                        } else {
                          setNewTeam({ ...newTeam, branch_id: e.target.value });
                        }
                      }}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2"
                    >
                      <option value="">지점을 선택하세요</option>
                      {branches.length > 0 ? (
                        branches.map(branch => (
                          <option key={branch.id} value={branch.id}>
                            {branch.name}
                          </option>
                        ))
                      ) : (
                        <>
                          <option value="39ae9561-92a5-44d1-9593-32e866839647">AIO지점</option>
                          <option value="29b48feb-e020-43d8-92ed-b94f2c3661b2">에듀바이저스</option>
                        </>
                      )}
                    </select>
                  </div>

                  <div className="bg-blue-50 p-3 rounded-lg">
                    <p className="text-sm text-blue-800">
                      <strong>독립된 팀 구조:</strong> 모든 팀은 독립적으로 운영됩니다. 
                      1팀과 1-1팀은 서로 다른 독립된 팀입니다.
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      설명
                    </label>
                    <textarea
                      value={editingTeam?.description || newTeam.description}
                      onChange={(e) => {
                        if (editingTeam) {
                          setEditingTeam({ ...editingTeam, description: e.target.value });
                        } else {
                          setNewTeam({ ...newTeam, description: e.target.value });
                        }
                      }}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2"
                      rows={3}
                      placeholder="팀 설명을 입력하세요"
                    />
                  </div>
                </div>

                <div className="flex justify-end space-x-3 mt-6">
                  <button
                    onClick={() => {
                      setShowTeamModal(false);
                      setEditingTeam(null);
                      setNewTeam({
                        name: "",
                        branch_id: "",
                        description: "",
                        parent_team_id: "",
                      });
                    }}
                    className="px-4 py-2 text-gray-700 bg-gray-200 rounded-lg hover:bg-gray-300 transition-colors"
                  >
                    취소
                  </button>
                  <button
                    onClick={saveTeam}
                    className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                  >
                    {editingTeam ? "수정" : "추가"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 권한 추가 모달 */}
          {showAddModal && (
            <div className="fixed inset-0 bg-[#00000070] bg-opacity-50 flex items-center justify-center z-50">
              <div className="bg-white rounded-lg p-6 w-full max-w-md">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">권한 추가</h3>
                
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      사용자 선택
                    </label>
                    <select
                      value={newPermission.user_id}
                      onChange={(e) => setNewPermission(prev => ({ ...prev, user_id: e.target.value, accessible_user_ids: [] }))}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2"
                    >
                      <option value="">사용자를 선택하세요</option>
                      {users.map(user => (
                        <option key={user.id} value={user.id}>
                          {user.name} ({user.email})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      권한 타입
                    </label>
                    <select
                      value={newPermission.permission_type}
                      onChange={(e) => setNewPermission(prev => ({ 
                        ...prev, 
                        permission_type: e.target.value as PermissionType,
                        accessible_user_ids: [],
                      }))}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2"
                    >
                      {permissionTypes.map(type => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {(newPermission.permission_type === "team_leader" || newPermission.permission_type === "sub_team_leader") && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        팀 선택
                      </label>
                      <select
                        value={newPermission.team_id}
                        onChange={(e) => setNewPermission(prev => ({ ...prev, team_id: e.target.value }))}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2"
                      >
                        <option value="">팀을 선택하세요</option>
                        {teams
                          .sort((a, b) => a.name.localeCompare(b.name))
                          .map(team => (
                            <option key={team.id} value={team.name}>
                              {team.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}

                  {(newPermission.permission_type === "branch_manager" ||
                    newPermission.permission_type === "team_leader" ||
                    newPermission.permission_type === "sub_team_leader") && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        담당 사원 선택
                      </label>
                      <div className="max-h-44 overflow-y-auto border border-gray-200 rounded-lg divide-y">
                        {users
                          .filter(user => user.id !== newPermission.user_id)
                          .map(member => {
                            const checked = newPermission.accessible_user_ids.includes(member.id);
                            return (
                              <label
                                key={member.id}
                                className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
                              >
                                <input
                                  type="checkbox"
                                  className="rounded text-blue-600 focus:ring-blue-500"
                                  checked={checked}
                                  onChange={(e) =>
                                    handleNewPermissionAccessibleToggle(member.id, e.target.checked)
                                  }
                                />
                                <span>
                                  {member.name}
                                  <span className="text-xs text-gray-400 ml-1">
                                    {member.team || member.branch || ""}
                                  </span>
                                </span>
                              </label>
                            );
                          })}
                        {users.filter(user => user.id !== newPermission.user_id).length === 0 && (
                          <div className="px-3 py-2 text-sm text-gray-400">
                            할당할 사용자가 없습니다.
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex justify-end space-x-3 mt-6">
                  <button
                    onClick={() => setShowAddModal(false)}
                    className="px-4 py-2 text-gray-700 bg-gray-200 rounded-lg hover:bg-gray-300 transition-colors"
                  >
                    취소
                  </button>
                  <button
                    onClick={async () => {
                      if (newPermission.user_id) {
                        await updatePermission(newPermission.user_id, {
                          permission_type: newPermission.permission_type,
                          team_id: newPermission.team_id ? newPermission.team_id : null,
                          accessible_user_ids: newPermission.accessible_user_ids,
                        });
                        setShowAddModal(false);
                        setNewPermission({
                          user_id: "",
                          permission_type: "employee",
                          team_id: "",
                          accessible_team_ids: [],
                          accessible_user_ids: [],
                        });
                      }
                    }}
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    추가
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </ThemeWrapper>
  );
}
