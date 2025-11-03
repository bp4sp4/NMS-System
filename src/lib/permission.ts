import { supabase } from './supabase';
import { User } from '@/types/user';

// 권한 타입 정의 (기존 데이터베이스 구조에 맞춤)
export type PermissionType = 'master_admin' | 'branch_manager' | 'team_leader' | 'sub_team_leader' | 'employee' | 'freelancer';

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

// 권한 관리 클래스
export class PermissionManager {
  private static instance: PermissionManager;
  private permissionCache: Map<string, DataAccessPermission> = new Map();

  static getInstance(): PermissionManager {
    if (!PermissionManager.instance) {
      PermissionManager.instance = new PermissionManager();
    }
    return PermissionManager.instance;
  }

  // 사용자 권한 정보 가져오기
  async getUserPermission(userId: string): Promise<any> {
    try {
      const { data, error } = await supabase
        .from('user_permissions')
        .select('*')
        .eq('user_id', userId)
        .single();

      if (error && error.code !== 'PGRST116') { // PGRST116은 "not found" 오류
        console.error('사용자 권한 조회 오류:', error);
        return null;
      }

      return data;
    } catch (error) {
      console.error('사용자 권한 조회 오류:', error);
      return null;
    }
  }

  // 사용자의 권한 타입 결정
  private async getUserPermissionType(user: User): Promise<PermissionType> {
    // 먼저 user_permissions 테이블에서 확인
    const permission = await this.getUserPermission(user.id);
    if (permission) {
      return permission.permission_type;
    }

    // 기존 users 테이블의 정보로 폴백
    if (user.is_super_admin) {
      return 'master_admin';
    }
    
    if (user.is_admin) {
      return 'branch_manager';
    }
    
    // 기본적으로 team 필드가 있으면 팀장으로 간주
    if (user.team && user.team !== '') {
      return 'team_leader';
    }
    
    return 'employee';
  }

  // 팀 계층 구조 가져오기 (하위 팀 포함)
  async getTeamHierarchy(teamName: string): Promise<string[]> {
    try {
      const { data: teamData, error } = await supabase
        .from('teams')
        .select('id, name, team_path, team_level')
        .eq('name', teamName)
        .single();

      if (error || !teamData) {
        return [teamName];
      }

      // 현재 팀과 하위 팀들 모두 가져오기
      const { data: subTeams, error: subError } = await supabase
        .from('teams')
        .select('name')
        .like('team_path', `${teamData.team_path}%`)
        .neq('name', teamName); // 자기 자신 제외

      if (subError) {
        console.error('하위 팀 조회 오류:', subError);
        return [teamName];
      }

      const allTeams = [teamName, ...(subTeams?.map(t => t.name) || [])];
      return allTeams;
    } catch (error) {
      console.error('팀 계층 구조 조회 오류:', error);
      return [teamName];
    }
  }

  // 사용자의 데이터 접근 권한 계산
  async getUserDataAccessPermission(user: User): Promise<DataAccessPermission> {
    const cacheKey = user.id;
    
    if (this.permissionCache.has(cacheKey)) {
      return this.permissionCache.get(cacheKey)!;
    }

    const permissionType = await this.getUserPermissionType(user);
    
    const dataAccess: DataAccessPermission = {
      canViewAll: false,
      canViewBranch: false,
      canViewTeam: false,
      canViewSubTeams: false,
      canViewOwn: true, // 기본적으로 본인 데이터는 조회 가능
      accessibleTeams: [],
      accessibleUsers: []
    };

    // 유현모는 master_admin처럼 모든 데이터 조회 가능
    const MANAGEMENT_SUPPORT_MANAGER_ID = "5cefa989-634d-4cc3-b61b-e5848baf25e8";
    const isHyunmoUser = (candidate: { id: string; name: string }) => {
      if (!candidate) {
        return false;
      }

      const normalizedName = candidate.name?.trim() || "";
      const normalizedNameNoSpace = normalizedName.replace(/\s+/g, "");

      return (
        candidate.id === MANAGEMENT_SUPPORT_MANAGER_ID ||
        normalizedName.includes("유현모") ||
        normalizedNameNoSpace.includes("유현모") ||
        normalizedNameNoSpace.includes("현모")
      );
    };

    // 유현모 체크
    const isHyunmo = isHyunmoUser({ id: user.id, name: user.name });
    if (isHyunmo) {
      dataAccess.canViewAll = true;
      dataAccess.canViewBranch = true;
      dataAccess.canViewTeam = true;
      dataAccess.canViewSubTeams = true;
      const { data: allTeams } = await supabase.from('teams').select('name');
      const { data: allUsers } = await supabase.from('users').select('id');
      dataAccess.accessibleTeams = allTeams?.map(t => t.name) || [];
      dataAccess.accessibleUsers = allUsers?.map(u => u.id) || [];
      this.permissionCache.set(cacheKey, dataAccess);
      return dataAccess;
    }

    switch (permissionType) {
      case 'master_admin':
        dataAccess.canViewAll = true;
        dataAccess.canViewBranch = true;
        dataAccess.canViewTeam = true;
        dataAccess.canViewSubTeams = true;
        // 모든 팀과 사용자에 접근 가능
        const { data: allTeams } = await supabase.from('teams').select('name');
        const { data: allUsers } = await supabase.from('users').select('id');
        dataAccess.accessibleTeams = allTeams?.map(t => t.name) || [];
        dataAccess.accessibleUsers = allUsers?.map(u => u.id) || [];
        break;

      case 'branch_manager':
        dataAccess.canViewBranch = true;
        dataAccess.canViewTeam = true;
        dataAccess.canViewSubTeams = true;
        // 본부장은 모든 지점의 데이터를 볼 수 있도록 수정
        const { data: branchTeams } = await supabase
          .from('teams')
          .select('name');
        const { data: branchUsers } = await supabase
          .from('users')
          .select('id');
        dataAccess.accessibleTeams = branchTeams?.map(t => t.name) || [];
        dataAccess.accessibleUsers = branchUsers?.map(u => u.id) || [];
        break;

      case 'team_leader':
        dataAccess.canViewTeam = true;
        dataAccess.canViewSubTeams = false; // 독립된 팀이므로 하위 팀 조회 불가
        // 같은 지점의 같은 팀 사용자에만 접근 가능
        if (user.team) {
          dataAccess.accessibleTeams = [user.team];
          
          const { data: teamUsers } = await supabase
            .from('users')
            .select('id')
            .eq('team', user.team)
            .eq('branch', user.branch); // 같은 지점 조건 추가
          dataAccess.accessibleUsers = teamUsers?.map(u => u.id) || [];
        }
        break;

      case 'sub_team_leader':
        dataAccess.canViewTeam = true;
        dataAccess.canViewSubTeams = false; // 독립된 팀이므로 하위 팀 조회 불가
        // 같은 지점의 같은 팀 사용자에만 접근 가능
        if (user.team) {
          dataAccess.accessibleTeams = [user.team];
          
          const { data: teamUsers } = await supabase
            .from('users')
            .select('id')
            .eq('team', user.team)
            .eq('branch', user.branch); // 같은 지점 조건 추가
          dataAccess.accessibleUsers = teamUsers?.map(u => u.id) || [];
        }
        break;

      case 'employee':
      case 'freelancer':
        // 본인 데이터만 조회 가능
        dataAccess.accessibleUsers = [user.id];
        break;
    }

    this.permissionCache.set(cacheKey, dataAccess);
    return dataAccess;
  }

  // 특정 사용자의 데이터 조회 권한 확인
  async canViewUserData(currentUser: User, targetUserId: string): Promise<boolean> {
    const dataAccess = await this.getUserDataAccessPermission(currentUser);
    
    if (dataAccess.canViewAll) {
      return true;
    }

    return dataAccess.accessibleUsers.includes(targetUserId);
  }

  // 특정 팀의 데이터 조회 권한 확인
  async canViewTeamData(currentUser: User, targetTeamName: string): Promise<boolean> {
    const dataAccess = await this.getUserDataAccessPermission(currentUser);
    
    if (dataAccess.canViewAll || dataAccess.canViewBranch) {
      return true;
    }

    return dataAccess.accessibleTeams.includes(targetTeamName);
  }

  // CRM 데이터 필터링 (기존 customers 테이블 구조에 맞춤)
  async filterCRMDataByPermission(crmData: any[], currentUser: User): Promise<any[]> {
    const dataAccess = await this.getUserDataAccessPermission(currentUser);
    
    if (dataAccess.canViewAll) {
      return crmData;
    }

    // 접근 가능한 사용자들의 이름 목록 가져오기
    const { data: accessibleUserNames } = await supabase
      .from('users')
      .select('name')
      .in('id', dataAccess.accessibleUsers);

    const accessibleNames = accessibleUserNames?.map(u => u.name) || [];

    return crmData.filter(item => {
      // manager 필드(사용자 이름)로 필터링
      const canViewByManager = accessibleNames.includes(item.manager);
      const canViewByTeam = dataAccess.accessibleTeams.includes(item.team);
      
      // 팀장/하위팀장의 경우 같은 지점인지도 확인
      if (dataAccess.canViewTeam && !dataAccess.canViewBranch) {
        return canViewByManager && item.branch === currentUser.branch;
      }
      
      return canViewByManager || canViewByTeam;
    });
  }

  // 권한 캐시 초기화
  clearCache(): void {
    this.permissionCache.clear();
  }
}

// 권한 관리자 인스턴스
export const permissionManager = PermissionManager.getInstance();

// 편의 함수들
export const canViewUserData = (currentUser: User, targetUserId: string) => 
  permissionManager.canViewUserData(currentUser, targetUserId);

export const canViewTeamData = (currentUser: User, targetTeamName: string) => 
  permissionManager.canViewTeamData(currentUser, targetTeamName);

export const filterCRMDataByPermission = (crmData: any[], currentUser: User) => 
  permissionManager.filterCRMDataByPermission(crmData, currentUser);

export const getUserDataAccessPermission = (user: User) => 
  permissionManager.getUserDataAccessPermission(user);
