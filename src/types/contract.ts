// 전자계약 관련 타입 정의

export interface Contract {
  id: string;
  contract_number: string;
  template_id: string;
  title: string;
  contract_type: ContractType;
  customer_id?: string;
  customer_name: string;
  customer_phone?: string;
  customer_email?: string;
  contract_data: Record<string, any>;
  contract_amount: number;
  contract_period_start?: string;
  contract_period_end?: string;
  status: ContractStatus;
  priority: ContractPriority;
  applicant_id: string;
  current_approver_id?: string;
  approval_flow: any;
  digital_signature_data?: DigitalSignatureData;
  signed_at?: string;
  effective_date?: string;
  expiry_date?: string;
  attachments?: ContractAttachment[];
  notes?: string;
  created_at: string;
  updated_at: string;

  // 조인된 데이터
  applicant_name?: string;
  applicant_branch?: string;
  current_approver_name?: string;
  template?: any;
  customer?: any;
  applicant?: any;
}

export type ContractType =
  | "교육계약서"
  | "상담계약서"
  | "파트너십계약서"
  | "기타업무계약서"
  | "표준 근로계약서";

export type ContractStatus =
  | "draft" // 임시저장
  | "pending" // 승인대기
  | "approved" // 승인됨
  | "rejected" // 반려됨
  | "signed" // 서명완료
  | "active" // 계약진행중
  | "expired" // 계약만료
  | "cancelled"; // 계약취소

export type ContractPriority = "low" | "normal" | "high" | "urgent";

export interface ContractAttachment {
  id: string;
  file_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  uploaded_by: string;
  created_at: string;
}

export interface DigitalSignatureData {
  signature_image?: string; // 서명 이미지 (base64)
  signature_timestamp: string;
  signer_ip?: string;
  signer_user_agent?: string;
  certificate_info?: {
    issuer: string;
    valid_from: string;
    valid_to: string;
  };
}

export interface ContractSignature {
  id: string;
  contract_id: string;
  signer_id: string;
  signature_data: string; // base64 인코딩된 이미지 데이터
  signed_at: string;
  created_at: string;
  updated_at: string;

  // 조인된 데이터
  signer?: {
    name: string;
    branch: string;
  };
}

export interface ContractApprovalHistory {
  id: string;
  contract_id: string;
  approver_id: string;
  action: "approve" | "reject" | "return" | "delegate";
  comment?: string;
  step_order: number;
  created_at: string;

  // 조인된 데이터
  approver_name?: string;
  approver?: any;
}

export interface ContractNotification {
  id: string;
  contract_id: string;
  user_id: string;
  notification_type:
    | "approval_required"
    | "contract_signed"
    | "contract_expiring"
    | "contract_expired"
    | "contract_approved"
    | "contract_rejected";
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

// API 응답 타입
export interface ContractApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

// 계약서 생성 요청 타입
export interface CreateContractRequest {
  template_id: string;
  title: string;
  contract_type: ContractType;
  customer_id?: string;
  customer_name: string;
  customer_phone?: string;
  customer_email?: string;
  contract_data: Record<string, any>;
  contract_amount?: number;
  contract_period_start?: string;
  contract_period_end?: string;
  priority?: ContractPriority;
  attachments?: File[];
  notes?: string;
}

// 계약서 승인 처리 요청 타입
export interface ContractApprovalRequest {
  contract_id: string;
  action: "approve" | "reject" | "return" | "delegate";
  comment?: string;
  delegate_to?: string;
}

// 계약서 서명 요청 타입
export interface ContractSignatureRequest {
  contract_id: string;
  signature_data: DigitalSignatureData;
  signer_type: "internal" | "external";
  signer_name?: string;
  signer_email?: string;
}

// 검색 및 필터링 타입
export interface ContractFilter {
  status?: ContractStatus[];
  contract_type?: ContractType[];
  priority?: ContractPriority[];
  applicant_id?: string;
  approver_id?: string;
  customer_id?: string;
  date_from?: string;
  date_to?: string;
  search?: string;
}

export interface ContractSort {
  field:
    | "created_at"
    | "updated_at"
    | "title"
    | "priority"
    | "contract_amount"
    | "effective_date";
  order: "asc" | "desc";
}

// 통계 타입
export interface ContractStats {
  total_contracts: number;
  pending_approvals: number;
  my_contracts: number;
  signed_this_month: number;
  expired_this_month: number;
  total_contract_amount: number;
  average_contract_amount: number;
}

// 계약서 템플릿 필드 타입
export interface ContractFormField {
  name: string;
  type:
    | "text"
    | "date"
    | "number"
    | "select"
    | "textarea"
    | "file"
    | "email"
    | "phone"
    | "checkbox";
  label: string;
  required: boolean;
  options?: string[];
  placeholder?: string;
  validation?: {
    min?: number;
    max?: number;
    pattern?: string;
    message?: string;
  };
}

// 계약서 양식 컴포넌트 props 타입
export interface ContractFormProps {
  template: any;
  initialData?: Record<string, any>;
  onSubmit: (data: Record<string, any>) => void;
  onSave?: (data: Record<string, any>) => void;
  readonly?: boolean;
  loading?: boolean;
  customerData?: any; // CRM에서 가져온 고객 데이터
}

// 계약서 필드 컴포넌트 props 타입
export interface ContractFieldProps {
  field: ContractFormField;
  value: any;
  onChange: (value: any) => void;
  error?: string;
  disabled?: boolean;
  customerData?: any; // 고객 데이터 자동 채우기용
}

// 계약서 검증 결과 타입
export interface ContractValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
}

// 계약서 알림 설정 타입
export interface ContractNotificationSettings {
  approval_required: boolean;
  contract_signed: boolean;
  contract_expiring: boolean;
  contract_expired: boolean;
  days_before_expiry: number; // 만료 전 알림 일수
}
