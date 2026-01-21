# 매출등록 / 학생관리 아키텍처 지도 (비개발자용)

## 전체 구조
- **클라이언트(브라우저)**  
  - 매출등록 페이지: `src/app/sales/page.tsx`  
  - 학생관리 페이지: `src/app/crm/page.tsx`
- **서버/API (Next.js App Router)**  
  - `src/app/api/...` (예: `customers`, `student_management`)
- **데이터베이스 (Supabase/PostgreSQL)**  
  - 주요 테이블: `customers`, `student_management`, `previous_month_settings`, `customer_edit_logs` 등
- **외부 연동**  
  - 인증/스토리지: Supabase (내부망 개념으로 이해)

## 시스템 경계
- 내부: 브라우저 ↔ Next.js API ↔ Supabase DB
- 외부: Supabase 서비스(인증/DB/스토리지) — 네트워크 장애 시 영향

## 데이터 흐름
1) **조회**: 브라우저 → API → DB `SELECT` → 브라우저 테이블 표시  
2) **등록/수정**: 브라우저 폼/모달 → API → DB `INSERT/UPDATE` → 성공 시 재조회  
3) **삭제**: 브라우저 선택/버튼 → API → DB `DELETE` → 성공 시 재조회  
4) **전월처리**: 브라우저에서 `previous_month_settings` 조회 → 보정된 날짜로 `customers` 저장  
5) **동기화(매출→학생관리)**: 매출(`customers`) 변경 시 학생관리(`student_management`)를 매칭 키로 업데이트/삭제

## 규칙·검증 지점
- 날짜 기본값: 기간 모달 열 때 당월 1일~오늘  
- 권한: master_admin/full admin만 전체 데이터, 나머지는 권한 범위 내 표시  
- 등록일자 수정: master_admin만 가능, UTC로 저장 후 KST로 표시  
- 전월처리: `previous_month_settings` 활성/완비 필요  
- 과목수 제한: 최대 8과목, 초과 시 저장 차단  
- 담당자/팀장: teamLeaderMap으로 표시(편집 불가)

## 바꾸면 위험한 구간
- 날짜 보정(전월처리, UTC↔KST 변환)  
- 권한 필터(master_admin/branch_manager 조건)  
- 매출→학생관리 동기화(매칭 키: 이름/연락처/학생ID)  
- 전월설정(`previous_month_settings`) 로직

## 외부 영향
- Supabase 가용성/네트워크: 실패 시 조회/저장 모두 영향  
- 브라우저 시간대: 표시용 날짜는 KST 기준 포맷팅

## 로그/복구
- 에러 로그: 브라우저 콘솔(개발 모드), 서버 로그, Supabase 오류  
- 활동/수정 로그: `customer_edit_logs` 등  
- 복구 가이드  
  - 저장 실패: 경고 확인 → 네트워크/권한/필수 필드 재확인 → 재시도  
  - 날짜 밀림: 입력(YYYY-MM-DD) 재확인 → 전월처리 설정 확인 → 재저장  
  - 리스트 미표시: 권한 확인 → 필터 초기화 → 새로고침  
  - 동기화 누락: 매출 재조회 후 학생관리 수동 조회/재동기화

## 주요 DB 테이블(요약)
- `customers` (매출)  
  - id, customer_name, contact, institution, course_type/detail_course, payment_date, payment_amount, registrationDate/created_at, manager, team, refund_status
- `student_management` (학생관리)  
  - id, customer_name, contact, student_id, course_type/detail, registrationDate, paymentDate, manager, team
- `previous_month_settings`  
  - id, target_year, target_month, is_active
- `customer_edit_logs` (수정/활동 로그)  
  - id, customer_id, changed_fields, actor, created_at

## 회의용 한 줄 멘트
> 브라우저에서 입력한 매출/학생관리 데이터는 Next.js API를 거쳐 Supabase DB에 저장되며, 매출과 학생관리 테이블이 매칭 키로 동기화됩니다. 날짜는 UTC로 저장하고 한국 시간대로 표시해 하루 밀림을 방지합니다. master_admin만 전체 데이터와 등록일자 수정을 할 수 있으니, 날짜 보정·권한 필터·동기화 키 변경 시 특히 주의하세요.
