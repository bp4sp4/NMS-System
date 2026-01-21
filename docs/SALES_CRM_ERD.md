# 매출등록 / 학생관리 ERD 다이어그램 (비개발자용)

## 테이블 관계도

```
┌─────────────────────────────────────────────────────────┐
│                    customers (매출)                      │
├─────────────────────────────────────────────────────────┤
│ PK  id                    UUID (고유 식별자)             │
│     customer_name         TEXT (문자열) - 고객명         │
│     contact               TEXT (문자열) - 연락처           │
│     student_id            TEXT (문자열, NULL 가능) - 학생ID │
│     institution           TEXT (문자열) - 등록기관         │
│     course_type           TEXT (문자열) - 과정분류         │
│     detail_course         TEXT (문자열) - 세부과정        │
│     education             TEXT (문자열) - 최종학력         │
│     region                TEXT (문자열) - 지역             │
│     sub_region            TEXT (문자열, NULL 가능) - 세부지역 │
│     payment_date          DATE (날짜, NULL 가능) - 결제일자 │
│     payment_amount        INTEGER (숫자) - 결제금액       │
│     commission            INTEGER (숫자) - 수수료         │
│     class_start_date      DATE (날짜, NULL 가능) - 개강일 │
│     practice_scheduled_date TEXT (문자열, NULL 가능) - 실습예정일 │
│     subject_theory_count   INTEGER (숫자) - 이론과목수    │
│     subject_face_to_face_count INTEGER (숫자) - 대면과목수 │
│     subject_practice_count INTEGER (숫자) - 실습과목수    │
│     inflow_path           TEXT (문자열) - 유입경로         │
│     manager               TEXT (문자열) - 담당자           │
│     team                  TEXT (문자열) - 팀             │
│     branch                TEXT (문자열) - 지점            │
│     customer_type         TEXT (문자열) - 고객유형         │
│     status                TEXT (문자열) - 상태           │
│     created_at            TIMESTAMP (날짜시간, UTC 저장) - 등록일자 │
│     updated_at            TIMESTAMP (날짜시간) - 수정일자 │
│     refund_status         TEXT (문자열) - 환불상태        │
│     modification_request  TEXT (문자열) - 수정요청상태     │
│     special_note          TEXT (문자열, NULL 가능) - 특이사항 │
│     notes                 TEXT (문자열, NULL 가능) - 기재사항 │
└─────────────────────────────────────────────────────────┘
         │
         │ 매칭 키: customer_name + contact + student_id
         │ (동기화 관계)
         │
         ▼
┌─────────────────────────────────────────────────────────┐
│              student_management (학생관리)                 │
├─────────────────────────────────────────────────────────┤
│ PK  id                    UUID (고유 식별자)             │
│     customer_name         TEXT (문자열) - 고객명          │
│     contact               TEXT (문자열) - 연락처          │
│     student_id            TEXT (문자열, NULL 가능) - 학생ID │
│     institution           TEXT (문자열) - 등록기관        │
│     course_type           TEXT (문자열) - 과정분류         │
│     detail_course         TEXT (문자열) - 세부과정         │
│     education             TEXT (문자열) - 최종학력          │
│     region                TEXT (문자열) - 지역             │
│     sub_region            TEXT (문자열, NULL 가능) - 세부지역 │
│     payment_date          DATE (날짜, NULL 가능) - 결제일자 │
│     payment_amount        INTEGER (숫자) - 결제금액        │
│     commission            INTEGER (숫자) - 수수료          │
│     class_start_date      DATE (날짜, NULL 가능) - 개강일  │
│     practice_scheduled_date TEXT (문자열, NULL 가능) - 실습예정일 │
│     subject_theory_count   INTEGER (숫자) - 이론과목수     │
│     subject_face_to_face_count INTEGER (숫자) - 대면과목수 │
│     subject_practice_count INTEGER (숫자) - 실습과목수     │
│     inflow_path           TEXT (문자열) - 유입경로          │
│     manager               TEXT (문자열) - 담당자            │
│     team                  TEXT (문자열) - 팀               │
│     branch                TEXT (문자열) - 지점             │
│     customer_type         TEXT (문자열) - 고객유형          │
│     status                TEXT (문자열) - 상태              │
│     created_at            TIMESTAMP (날짜시간, UTC 저장) - 등록일자 │
│     updated_at            TIMESTAMP (날짜시간) - 수정일자  │
└─────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────┐
│         previous_month_settings (전월처리 설정)           │
├─────────────────────────────────────────────────────────┤
│ PK  id                    UUID (고유 식별자)             │
│     target_year           INTEGER (숫자, NULL 가능) - 대상 년도 │
│     target_month          INTEGER (숫자, 1-12) - 대상 월  │
│     is_active             BOOLEAN (참/거짓) - 활성화 여부  │
│     created_at            TIMESTAMP (날짜시간) - 생성일자   │
│     updated_at            TIMESTAMP (날짜시간) - 수정일자  │
└─────────────────────────────────────────────────────────┘
         │
         │ 참조: customers.created_at 계산 시 사용
         │

┌─────────────────────────────────────────────────────────┐
│         customer_edit_logs (수정/활동 로그)              │
├─────────────────────────────────────────────────────────┤
│ PK  id                    UUID (고유 식별자)             │
│ FK  customer_id           UUID → customers.id (고객 ID)  │
│     changed_fields        JSONB (JSON 객체) - 변경된 필드 목록 │
│     old_values            JSONB (JSON 객체) - 이전 값     │
│     new_values            JSONB (JSON 객체) - 새 값       │
│     actor_id              TEXT (문자열) - 수정자 ID       │
│     actor_name            TEXT (문자열) - 수정자 이름     │
│     actor_branch          TEXT (문자열) - 수정자 지점     │
│     actor_team            TEXT (문자열) - 수정자 팀       │
│     action                TEXT (문자열: CREATE/UPDATE/DELETE) - 액션 타입 │
│     created_at            TIMESTAMP (날짜시간) - 로그 생성일자 │
└─────────────────────────────────────────────────────────┘
         │
         │ 참조: customers.id
         │
```

## 테이블 관계 설명

### 1. customers ↔ student_management (동기화 관계)

**관계 유형**: 논리적 매칭 (Foreign Key 없음, 애플리케이션 레벨 동기화)

**매칭 키**:
- `customer_name` (고객명)
- `contact` (연락처)
- `student_id` (학생ID)

**동기화 규칙**:
- 매출(`customers`) 등록 시 → 학생관리(`student_management`)에도 자동 저장
- 매출 수정 시 → 학생관리도 함께 업데이트 (매칭 키로 찾아서)
- 매출 삭제 시 → 학생관리도 함께 삭제 (매칭 키로 찾아서)

**주의사항**:
- 매칭 키(`customer_name`, `contact`, `student_id`) 중 하나라도 변경되면 동기화 실패 가능
- 학생관리에서 직접 등록한 데이터는 매출 테이블에 없을 수 있음

### 2. customers ↔ customer_edit_logs (로그 관계)

**관계 유형**: Foreign Key 관계

**관계**:
- `customer_edit_logs.customer_id` → `customers.id`
- customers 테이블의 모든 변경사항이 로그에 기록됨

**기록 내용**:
- CREATE: 신규 등록
- UPDATE: 수정 (변경된 필드와 이전/새 값)
- DELETE: 삭제

### 3. previous_month_settings (전월처리 설정)

**용도**: 전월처리 기능 활성화 시 사용할 년도/월 설정

**영향**:
- `customers` 테이블의 `created_at` 계산 시 참조
- 활성화되어 있으면 설정된 년도/월로 `created_at` 저장

## 주요 필드 설명

### customers 테이블

| 필드명 | 타입 | 설명 | 비고 |
|--------|------|------|------|
| id | UUID | 고유 식별자 | Primary Key |
| customer_name | TEXT (문자열) | 고객명 | 매칭 키 |
| contact | TEXT (문자열) | 연락처 | 매칭 키 |
| student_id | TEXT (문자열) | 학생ID | 매칭 키, NULL 가능 |
| institution | TEXT (문자열) | 등록기관 | |
| course_type | TEXT (문자열) | 과정분류 | |
| detail_course | TEXT (문자열) | 세부과정 | |
| education | TEXT (문자열) | 최종학력 | |
| region | TEXT (문자열) | 지역 | |
| sub_region | TEXT (문자열) | 세부지역 | NULL 가능 |
| payment_date | DATE (날짜) | 결제일자 | NULL 가능 |
| payment_amount | INTEGER (숫자) | 결제금액 | |
| commission | INTEGER (숫자) | 수수료 | 자동 계산 |
| class_start_date | DATE (날짜) | 개강일 | NULL 가능 |
| practice_scheduled_date | TEXT (문자열) | 실습예정일 | NULL 가능 |
| subject_theory_count | INTEGER (숫자) | 이론과목수 | |
| subject_face_to_face_count | INTEGER (숫자) | 대면과목수 | |
| subject_practice_count | INTEGER (숫자) | 실습과목수 | |
| inflow_path | TEXT (문자열) | 유입경로 | |
| manager | TEXT (문자열) | 담당자 | |
| team | TEXT (문자열) | 팀 | |
| branch | TEXT (문자열) | 지점 | |
| customer_type | TEXT (문자열) | 고객유형 | |
| status | TEXT (문자열) | 상태 | |
| created_at | TIMESTAMP (날짜시간) | 등록일자 | UTC 저장, master_admin만 수정 가능 |
| updated_at | TIMESTAMP (날짜시간) | 수정일자 | |
| refund_status | TEXT (문자열) | 환불상태 | 'none', 'completed' |
| modification_request | TEXT (문자열) | 수정요청상태 | 'none', 'requested' |
| special_note | TEXT (문자열) | 특이사항 | NULL 가능 |
| notes | TEXT (문자열) | 기재사항 | NULL 가능 |

### student_management 테이블

| 필드명 | 타입 | 설명 | 비고 |
|--------|------|------|------|
| id | UUID | 고유 식별자 | Primary Key |
| customer_name | TEXT (문자열) | 고객명 | 매칭 키 |
| contact | TEXT (문자열) | 연락처 | 매칭 키 |
| student_id | TEXT (문자열) | 학생ID | 매칭 키, NULL 가능 |
| institution | TEXT (문자열) | 등록기관 | |
| course_type | TEXT (문자열) | 과정분류 | |
| detail_course | TEXT (문자열) | 세부과정 | |
| education | TEXT (문자열) | 최종학력 | |
| region | TEXT (문자열) | 지역 | |
| sub_region | TEXT (문자열) | 세부지역 | NULL 가능 |
| payment_date | DATE (날짜) | 결제일자 | NULL 가능 |
| payment_amount | INTEGER (숫자) | 결제금액 | |
| commission | INTEGER (숫자) | 수수료 | |
| class_start_date | DATE (날짜) | 개강일 | NULL 가능 |
| practice_scheduled_date | TEXT (문자열) | 실습예정일 | NULL 가능 |
| subject_theory_count | INTEGER (숫자) | 이론과목수 | |
| subject_face_to_face_count | INTEGER (숫자) | 대면과목수 | |
| subject_practice_count | INTEGER (숫자) | 실습과목수 | |
| inflow_path | TEXT (문자열) | 유입경로 | |
| manager | TEXT (문자열) | 담당자 | |
| team | TEXT (문자열) | 팀 | |
| branch | TEXT (문자열) | 지점 | |
| customer_type | TEXT (문자열) | 고객유형 | |
| status | TEXT (문자열) | 상태 | |
| created_at | TIMESTAMP (날짜시간) | 등록일자 | UTC 저장 |
| updated_at | TIMESTAMP (날짜시간) | 수정일자 | |

### previous_month_settings 테이블

| 필드명 | 타입 | 설명 | 비고 |
|--------|------|------|------|
| id | UUID | 고유 식별자 | Primary Key |
| target_year | INTEGER (숫자) | 대상 년도 | 전월처리 시 사용할 년도, NULL 가능 |
| target_month | INTEGER (숫자) | 대상 월 | 전월처리 시 사용할 월 (1-12) |
| is_active | BOOLEAN (참/거짓) | 활성화 여부 | true일 때만 전월처리 적용 |
| created_at | TIMESTAMP (날짜시간) | 생성일자 | |
| updated_at | TIMESTAMP (날짜시간) | 수정일자 | |

### customer_edit_logs 테이블

| 필드명 | 타입 | 설명 | 비고 |
|--------|------|------|------|
| id | UUID | 고유 식별자 | Primary Key |
| customer_id | UUID | 고객 ID | Foreign Key → customers.id |
| changed_fields | JSONB (JSON 객체) | 변경된 필드 목록 | JSON 형식으로 저장 |
| old_values | JSONB (JSON 객체) | 이전 값 | JSON 형식으로 저장 |
| new_values | JSONB (JSON 객체) | 새 값 | JSON 형식으로 저장 |
| actor_id | TEXT (문자열) | 수정자 ID | |
| actor_name | TEXT (문자열) | 수정자 이름 | |
| actor_branch | TEXT (문자열) | 수정자 지점 | |
| actor_team | TEXT (문자열) | 수정자 팀 | |
| action | TEXT (문자열) | 액션 타입 | 'CREATE', 'UPDATE', 'DELETE' |
| created_at | TIMESTAMP (날짜시간) | 로그 생성일자 | |

## 데이터 흐름 예시

### 시나리오 1: 매출 등록
```
1. 사용자가 매출등록 페이지에서 데이터 입력
2. customers 테이블에 INSERT
3. 동일한 데이터를 student_management 테이블에도 INSERT
4. customer_edit_logs에 CREATE 로그 기록
```

### 시나리오 2: 매출 수정
```
1. 사용자가 매출등록 페이지에서 데이터 수정
2. customers 테이블 UPDATE
3. customer_name, contact, student_id로 student_management 찾아서 UPDATE
4. customer_edit_logs에 UPDATE 로그 기록
```

### 시나리오 3: 매출 삭제
```
1. 사용자가 매출등록 페이지에서 데이터 삭제
2. customers 테이블 DELETE
3. customer_name, contact, student_id로 student_management 찾아서 DELETE
4. customer_edit_logs에 DELETE 로그 기록
```

## 위험 지점

### 1. 동기화 실패 가능성
- 매칭 키(`customer_name`, `contact`, `student_id`) 중 하나라도 변경되면 동기화 실패
- 예: 고객명 오타 수정 시 → 학생관리에서 찾지 못함

### 2. 데이터 불일치
- 학생관리에서 직접 등록한 데이터는 매출 테이블에 없을 수 있음
- 매출에서 삭제했지만 학생관리에는 남아있을 수 있음 (매칭 실패 시)

### 3. 날짜 시간대 문제
- `created_at`은 UTC로 저장되지만 한국 시간대로 표시
- 전월처리 설정이 활성화되어 있으면 `target_year`, `target_month`로 저장

## 복구 방법

### 동기화 실패 시
1. 매칭 키 확인: `customer_name`, `contact`, `student_id` 일치 여부 확인
2. 수동 동기화: 매출 데이터 기준으로 학생관리 수동 업데이트
3. 로그 확인: `customer_edit_logs`에서 변경 이력 확인

### 데이터 불일치 시
1. 매출 테이블 기준으로 학생관리 확인
2. 학생관리 테이블 기준으로 매출 확인
3. 불일치 데이터 수동 정리
