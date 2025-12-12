# 전자계약 시스템 설계 문서

## 1. 전체 시스템 구조

### 1.1 아키텍처 개요
```
┌─────────────────────────────────────────────────────────────┐
│                    전자계약 시스템                            │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────────┐         ┌──────────────┐                 │
│  │   어드민     │         │   일반 사용자 │                 │
│  │  (관리자)    │         │              │                 │
│  └──────┬───────┘         └──────┬───────┘                 │
│         │                        │                          │
│         │                        │                          │
│  ┌──────▼────────────────────────▼──────┐                  │
│  │      전자계약 관리 시스템              │                  │
│  │  - 템플릿 관리                         │                  │
│  │  - 계약서 생성/할당                    │                  │
│  │  - 권한 관리                           │                  │
│  └──────┬───────────────────────────────┘                  │
│         │                                                   │
│  ┌──────▼──────┐                                           │
│  │   데이터베이스 │                                           │
│  │  - 계약서      │                                           │
│  │  - 템플릿      │                                           │
│  │  - 할당 정보   │                                           │
│  └─────────────┘                                           │
└─────────────────────────────────────────────────────────────┘
```

### 1.2 데이터베이스 스키마

#### contracts 테이블 (기존 확장)
```sql
- id: UUID (PK)
- template_id: UUID (FK → contract_templates)
- title: VARCHAR
- status: ENUM('pending', 'in_progress', 'completed', 'rejected')
- assigned_to: UUID (FK → users) -- 할당된 사용자
- assigned_by: UUID (FK → users) -- 할당한 관리자
- form_data: JSONB
- rendered_content: TEXT
- submitted_at: TIMESTAMP
- created_at: TIMESTAMP
- updated_at: TIMESTAMP
```

#### contract_assignments 테이블 (신규)
```sql
- id: UUID (PK)
- contract_id: UUID (FK → contracts)
- assigned_to: UUID (FK → users)
- assigned_by: UUID (FK → users)
- status: ENUM('pending', 'in_progress', 'completed', 'rejected')
- assigned_at: TIMESTAMP
- completed_at: TIMESTAMP
- created_at: TIMESTAMP
```

#### users 테이블 (확장)
```sql
- id: UUID (PK)
- email: VARCHAR
- name: VARCHAR
- branch: VARCHAR -- '경영지원본부' 등
- role: ENUM('admin', 'user')
- created_at: TIMESTAMP
```

## 2. 역할/권한 정의

### 2.1 역할별 권한 매트릭스

| 기능 | 어드민 (경영지원본부) | 일반 사용자 |
|------|---------------------|------------|
| 템플릿 조회 | ✅ 모든 템플릿 | ❌ |
| 템플릿 생성/수정 | ✅ | ❌ |
| 계약서 생성 요청 | ✅ | ❌ |
| 사용자 선택 | ✅ | ❌ |
| 할당된 계약서 조회 | ✅ 모든 계약서 | ✅ 본인 계약서만 |
| 계약서 작성 | ✅ | ✅ (본인 것만) |
| 계약서 제출 | ✅ | ✅ (본인 것만) |
| 계약서 다운로드 | ✅ 모든 계약서 | ✅ 본인 계약서만 |
| 계약서 삭제 | ✅ | ❌ |

### 2.2 권한 체크 로직

```typescript
// 권한 체크 함수
function canViewContract(user: User, contract: Contract): boolean {
  // 경영지원본부는 모든 계약서 조회 가능
  if (user.branch === '경영지원본부') {
    return true;
  }
  
  // 일반 사용자는 본인에게 할당된 계약서만 조회 가능
  return contract.assigned_to === user.id;
}

function canAssignContract(user: User): boolean {
  return user.branch === '경영지원본부' || user.role === 'admin';
}
```

## 3. 데이터 흐름

### 3.1 계약서 생성 및 할당 흐름

```
1. 어드민이 템플릿 선택
   ↓
2. 전송할 사용자 목록 선택
   ↓
3. 계약서 생성 (status: 'pending')
   ↓
4. contract_assignments 테이블에 할당 정보 저장
   ↓
5. 각 사용자의 "작성해야 할 계약서" 목록에 추가
   ↓
6. 사용자에게 알림 (선택사항)
```

### 3.2 사용자 계약서 작성 흐름

```
1. 사용자 로그인
   ↓
2. "작성해야 할 계약서" 목록 조회
   ↓
3. 계약서 선택 및 열기
   ↓
4. 필드 작성 (텍스트, 서명 등)
   ↓
5. 제출 버튼 클릭
   ↓
6. status: 'completed'로 변경
   ↓
7. submitted_at 업데이트
```

## 4. 주요 페이지 구조

### 4.1 어드민 페이지

#### 4.1.1 계약서 생성 페이지 (`/contracts/create`)
```
┌─────────────────────────────────────────┐
│  전자계약 생성                           │
├─────────────────────────────────────────┤
│                                         │
│  1. 템플릿 선택                         │
│     ┌─────────┐ ┌─────────┐            │
│     │템플릿 1 │ │템플릿 2 │            │
│     └─────────┘ └─────────┘            │
│                                         │
│  2. 사용자 선택                         │
│     ┌─────────────────────────────┐    │
│     │ ☑ 사용자1                   │    │
│     │ ☑ 사용자2                   │    │
│     │ ☐ 사용자3                   │    │
│     │ [전체 선택] [검색]          │    │
│     └─────────────────────────────┘    │
│                                         │
│  3. 미리보기 (선택사항)                 │
│                                         │
│  [계약서 생성 및 전송]                  │
└─────────────────────────────────────────┘
```

#### 4.1.2 계약서 관리 페이지 (`/contracts/admin`)
```
┌─────────────────────────────────────────┐
│  전자계약 관리                           │
├─────────────────────────────────────────┤
│  필터: [전체] [대기중] [진행중] [완료] │
│                                         │
│  ┌───────────────────────────────────┐ │
│  │ 계약서명 | 할당된 사용자 | 상태   │ │
│  │ 계약서1  | 홍길동        | 완료   │ │
│  │ 계약서2  | 김철수        | 진행중 │ │
│  └───────────────────────────────────┘ │
│                                         │
│  [다운로드] [상세보기] [삭제]          │
└─────────────────────────────────────────┘
```

### 4.2 사용자 페이지

#### 4.2.1 작성해야 할 계약서 목록 (`/contracts/pending`)
```
┌─────────────────────────────────────────┐
│  작성해야 할 전자계약                    │
├─────────────────────────────────────────┤
│                                         │
│  ┌───────────────────────────────────┐ │
│  │ 📄 계약서명                        │ │
│  │ 할당일: 2025.12.12                │ │
│  │ 상태: 대기중                       │ │
│  │ [작성하기]                         │ │
│  └───────────────────────────────────┘ │
│                                         │
│  ┌───────────────────────────────────┐ │
│  │ 📄 계약서명2                      │ │
│  │ 할당일: 2025.12.11                │ │
│  │ 상태: 진행중                       │ │
│  │ [계속 작성]                        │ │
│  └───────────────────────────────────┘ │
└─────────────────────────────────────────┘
```

#### 4.2.2 계약서 작성 페이지 (`/contracts/[id]/write`)
```
┌─────────────────────────────────────────┐
│  계약서 작성                             │
├─────────────────────────────────────────┤
│                                         │
│  [미리보기 영역]                        │
│                                         │
│  [입력 필드]                            │
│  - 이름: [____]                         │
│  - 서명: [서명하기]                     │
│                                         │
│  [임시저장] [제출하기]                  │
└─────────────────────────────────────────┘
```

#### 4.2.3 내 계약서 목록 (`/contracts/my`)
```
┌─────────────────────────────────────────┐
│  내 전자계약                             │
├─────────────────────────────────────────┤
│  필터: [전체] [대기중] [완료]           │
│                                         │
│  ┌───────────────────────────────────┐ │
│  │ 계약서명 | 상태 | 제출일 | [다운] │ │
│  │ 계약서1  | 완료 | 12.12  | [⬇]   │ │
│  └───────────────────────────────────┘ │
└─────────────────────────────────────────┘
```

## 5. API 엔드포인트 설계

### 5.1 템플릿 관리 API

#### GET `/api/contract-templates`
- **권한**: 어드민만
- **기능**: 모든 템플릿 목록 조회
- **응답**: `{ templates: Template[] }`

### 5.2 계약서 할당 API

#### POST `/api/contracts/assign`
- **권한**: 어드민만
- **요청**:
```json
{
  "template_id": "uuid",
  "user_ids": ["uuid1", "uuid2"],
  "title": "계약서 제목"
}
```
- **기능**: 템플릿을 선택한 사용자들에게 할당
- **응답**: `{ contracts: Contract[], assignments: Assignment[] }`

### 5.3 계약서 조회 API

#### GET `/api/contracts/pending`
- **권한**: 모든 사용자
- **기능**: 본인에게 할당된 대기중/진행중 계약서 조회
- **응답**: `{ contracts: Contract[] }`
- **필터링**: 자동으로 `assigned_to = current_user.id` 적용

#### GET `/api/contracts/my`
- **권한**: 모든 사용자
- **기능**: 본인이 작성한 모든 계약서 조회
- **응답**: `{ contracts: Contract[] }`
- **필터링**: 자동으로 `assigned_to = current_user.id` 적용

#### GET `/api/contracts/admin`
- **권한**: 경영지원본부만
- **기능**: 모든 계약서 조회
- **응답**: `{ contracts: Contract[] }`
- **필터링**: 권한 체크 후 모든 계약서 반환

#### GET `/api/contracts/[id]`
- **권한**: 경영지원본부 또는 본인 계약서
- **기능**: 특정 계약서 상세 조회
- **응답**: `{ contract: Contract }`
- **보안**: `canViewContract()` 체크

### 5.4 계약서 작성/제출 API

#### PUT `/api/contracts/[id]/write`
- **권한**: 본인 계약서만
- **요청**:
```json
{
  "form_data": { ... },
  "status": "in_progress" // 임시저장
}
```
- **기능**: 계약서 작성 (임시저장)

#### POST `/api/contracts/[id]/submit`
- **권한**: 본인 계약서만
- **요청**:
```json
{
  "form_data": { ... },
  "rendered_content": "..."
}
```
- **기능**: 계약서 제출 (status: 'completed')
- **응답**: `{ contract: Contract }`

### 5.5 사용자 목록 API

#### GET `/api/users/assignable`
- **권한**: 어드민만
- **기능**: 계약서 할당 가능한 사용자 목록 조회
- **응답**: `{ users: User[] }`
- **필터링**: 본인 제외 또는 특정 조건

## 6. 페이지 라우팅 구조

```
/contracts
├── /create                    # 어드민: 계약서 생성 및 할당
├── /admin                     # 어드민: 모든 계약서 관리
├── /pending                   # 사용자: 작성해야 할 계약서
├── /my                        # 사용자: 내 계약서 목록
├── /[id]
│   ├── /write                 # 사용자: 계약서 작성
│   ├── /edit                  # 어드민: 계약서 수정 (선택사항)
│   └── /view                  # 계약서 상세보기
└── /templates
    ├── /                      # 어드민: 템플릿 목록
    └── /[id]/edit             # 어드민: 템플릿 편집
```

## 7. 보안 고려사항

### 7.1 데이터 접근 제어
- 모든 API에서 `canViewContract()` 체크
- RLS (Row Level Security) 정책 적용 (Supabase 사용 시)
- 프론트엔드에서도 권한 체크 (UX 개선용, 보안은 서버에서)

### 7.2 감사 로그
- 계약서 할당/제출 시 로그 기록
- 수정 이력 추적

## 8. 구현 우선순위

### Phase 1: 기본 기능
1. ✅ 계약서 할당 API 구현
2. ✅ 사용자별 계약서 조회 필터링
3. ✅ 권한 체크 로직 구현
4. ✅ 작성해야 할 계약서 목록 페이지

### Phase 2: 사용자 경험 개선
1. ✅ 계약서 작성 페이지 개선
2. ✅ 제출 상태 관리
3. ✅ 알림 기능 (선택사항)

### Phase 3: 관리 기능
1. ✅ 어드민 대시보드
2. ✅ 통계 및 리포트
3. ✅ 일괄 할당 기능

## 9. 데이터베이스 마이그레이션

### 9.1 contracts 테이블 확장
```sql
ALTER TABLE contracts 
ADD COLUMN assigned_to UUID REFERENCES users(id),
ADD COLUMN assigned_by UUID REFERENCES users(id),
ADD COLUMN status VARCHAR(20) DEFAULT 'pending',
ADD COLUMN submitted_at TIMESTAMP;

CREATE INDEX idx_contracts_assigned_to ON contracts(assigned_to);
CREATE INDEX idx_contracts_status ON contracts(status);
```

### 9.2 contract_assignments 테이블 생성
```sql
CREATE TABLE contract_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  assigned_to UUID NOT NULL REFERENCES users(id),
  assigned_by UUID NOT NULL REFERENCES users(id),
  status VARCHAR(20) DEFAULT 'pending',
  assigned_at TIMESTAMP DEFAULT NOW(),
  completed_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_assignments_contract ON contract_assignments(contract_id);
CREATE INDEX idx_assignments_user ON contract_assignments(assigned_to);
CREATE INDEX idx_assignments_status ON contract_assignments(status);
```

## 10. 주요 컴포넌트 구조

### 10.1 공통 컴포넌트
- `ContractCard`: 계약서 카드 컴포넌트
- `UserSelector`: 사용자 선택 컴포넌트 (어드민용)
- `PermissionGuard`: 권한 체크 래퍼 컴포넌트
- `StatusBadge`: 상태 표시 배지

### 10.2 페이지 컴포넌트
- `CreateContractPage`: 계약서 생성 및 할당
- `PendingContractsPage`: 작성해야 할 계약서 목록
- `MyContractsPage`: 내 계약서 목록
- `AdminContractsPage`: 어드민 계약서 관리
- `WriteContractPage`: 계약서 작성
