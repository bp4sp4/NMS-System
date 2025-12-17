# Todo 보드 및 카드 테이블 설정 가이드

## 문제
`todo_cards` 테이블이 존재하지 않아 발생하는 오류를 해결하기 위한 설정 가이드입니다.

## 해결 방법

### 방법 1: Supabase 대시보드에서 직접 실행 (권장)

1. Supabase 대시보드에 로그인
2. 좌측 메뉴에서 **SQL Editor** 선택
3. `scripts/setup-todo-tables.sql` 파일의 내용을 복사
4. SQL Editor에 붙여넣기
5. **Run** 버튼 클릭

### 방법 2: Node.js 스크립트 실행

```bash
cd scripts
node setup-todo-tables.js
```

> 참고: Supabase JS 클라이언트로는 일부 SQL 문(정책, 트리거 등)을 직접 실행할 수 없으므로, 결국 대시보드에서 SQL을 직접 실행해야 합니다.

## 생성되는 테이블 및 구조

### todo_boards 테이블
- 사용자의 Todo 보드 정보 저장
- 컬럼: id, user_id, name, background_type, background_value, custom_columns, created_at, updated_at

### todo_cards 테이블
- Todo 카드 정보 저장
- 컬럼: id, board_id, title, description, status, position, cover_image, attachments, labels, checklist, created_at, updated_at

## 추가 기능

스크립트는 다음도 함께 설정합니다:
- 인덱스 생성 (성능 향상)
- Row Level Security (RLS) 정책
- 자동 업데이트 트리거 (updated_at)

## 확인 방법

SQL 실행 후 다음 쿼리로 테이블이 생성되었는지 확인할 수 있습니다:

```sql
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
AND table_name IN ('todo_boards', 'todo_cards');
```


