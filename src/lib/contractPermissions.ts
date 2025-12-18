/**
 * 전자계약 권한 체크 유틸리티
 */

export interface User {
  id: string;
  email: string;
  name: string;
  branch: string;
  role?: string; // 하위 호환성을 위해 유지
  is_admin?: boolean;
  is_super_admin?: boolean;
}

export interface Contract {
  id: string;
  assigned_to?: string | null;
  assigned_by?: string | null;
  status?: string;
  [key: string]: any;
}

/**
 * 경영지원본부 여부 확인
 */
export function isManagementSupport(user: User | null): boolean {
  if (!user) return false;
  return user.branch === '경영지원본부';
}

/**
 * 관리자 여부 확인
 */
export function isAdmin(user: User | null): boolean {
  if (!user) return false;
  return isManagementSupport(user) || user.is_admin === true || user.is_super_admin === true || user.role === 'admin' || user.role === 'super_admin';
}

/**
 * 계약서 조회 권한 확인
 */
export function canViewContract(user: User | null, contract: Contract): boolean {
  if (!user || !contract) return false;
  
  // 경영지원본부는 모든 계약서 조회 가능
  if (isManagementSupport(user)) {
    return true;
  }
  
  // 일반 사용자는 본인에게 할당된 계약서만 조회 가능
  return contract.assigned_to === user.id;
}

/**
 * 계약서 할당 권한 확인
 */
export function canAssignContract(user: User | null): boolean {
  if (!user) return false;
  return isAdmin(user);
}

/**
 * 계약서 작성 권한 확인 (pending/in_progress 상태)
 */
export function canWriteContract(user: User | null, contract: Contract): boolean {
  if (!user || !contract) return false;
  
  // 본인에게 할당된 계약서만 작성 가능
  return contract.assigned_to === user.id;
}

/**
 * 계약서 수정 권한 확인 (제출된 계약서도 수정 가능)
 */
export function canEditContract(user: User | null, contract: Contract): boolean {
  if (!user || !contract) return false;
  
  // 본인에게 할당된 계약서는 모든 상태에서 수정 가능
  return contract.assigned_to === user.id;
}

/**
 * 계약서 제출 권한 확인
 */
export function canSubmitContract(user: User | null, contract: Contract): boolean {
  if (!user || !contract) return false;
  
  // 본인에게 할당된 계약서만 제출 가능
  return contract.assigned_to === user.id && 
         (contract.status === 'pending' || contract.status === 'in_progress');
}

/**
 * 계약서 삭제 권한 확인
 */
export function canDeleteContract(user: User | null, contract: Contract): boolean {
  if (!user || !contract) return false;
  
  // 관리자만 삭제 가능
  return isAdmin(user);
}

/**
 * 계약서 다운로드 권한 확인
 */
export function canDownloadContract(user: User | null, contract: Contract): boolean {
  if (!user || !contract) return false;
  
  // 경영지원본부는 모든 계약서 다운로드 가능
  if (isManagementSupport(user)) {
    return true;
  }
  
  // 일반 사용자는 본인 계약서만 다운로드 가능
  return contract.assigned_to === user.id;
}


















