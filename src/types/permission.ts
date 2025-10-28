// 권한 관리 시스템 타입 정의

export interface Team {
  id: string;
  name: string;
  parent_team_id?: string | null; // 상위 팀 ID (계층 구조용)
  branch: string;
  team_leader_id?: string | null; // 팀장 ID
  description?: string;
  created_at: string;
  updated_at: string;
}

export interface UserPermission {
  id: string;
  user_id: string;
  permission_type: 'master_admin' | 'branch_manager' | 'team_leader' | 'sub_team_leader' | 'employee' | 'freelancer';
  team_id?: string | null; // 팀장/직원의 경우 소속 팀
  accessible_team_ids?: string[]; // 접근 가능한 팀 목록
  accessible_user_ids?: string[]; // 접근 가능한 사용자 목록
  created_at: string;
  updated_at: string;
}

export interface TeamHierarchy {
  team_id: string;
  parent_team_id?: string | null;
  level: number; // 계층 레벨 (0: 최상위, 1: 하위, ...)
  path: string; // 팀 경로 (예: "1팀/1-1팀/1-1-1팀")
}

// 권한 체크 함수 타입
export type PermissionChecker = (user: any, targetUserId?: string, targetTeamId?: string) => boolean;

// 데이터 접근 권한 타입
export interface DataAccessPermission {
  canViewAll: boolean; // 모든 데이터 조회 가능
  canViewBranch: boolean; // 본부 전체 조회 가능
  canViewTeam: boolean; // 팀 전체 조회 가능
  canViewSubTeams: boolean; // 하위 팀 조회 가능
  canViewOwn: boolean; // 본인 데이터만 조회 가능
  accessibleTeams: string[]; // 접근 가능한 팀 목록
  accessibleUsers: string[]; // 접근 가능한 사용자 목록
}
