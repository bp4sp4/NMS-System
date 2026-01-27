# 발표 멘트 초안 (customers 테이블, 어드민/수당/권한)

- `customers`는 매출·고객 데이터의 **단일 출처(Single Source of Truth)**.
- 어드민 화면, 지점장/팀장 조회, 수당 계산 모두 이 테이블을 기준으로 동작.
- **역할별 조회**: `branch`(지점), `team`(팀), `manager`(담당자)로 필터.  
  지점장 → 지점 전체, 팀장 → 팀 범위, 담당자 → 본인 건.
- **수당 계산**: `payment_amount`(결제금액)·`commission`(수수료) 사용.  
  계산 로직은 서비스 코드나 별도 정산 테이블에서 처리, 원천 데이터는 `customers`.
- **정산 투명성**: 결과를 `payouts/settlements` 같은 별도 테이블에 저장하고  
  근거 데이터(`customer_id`, `manager`)를 함께 기록해 추적 가능성 확보.
- **데이터 정합성 중요**: 권한·조회·정산이 모두 `customers`에 의존.  
  등록/수정/삭제 시 검증과 로그(`customer_edit_logs`)로 이력을 남겨야 함.
