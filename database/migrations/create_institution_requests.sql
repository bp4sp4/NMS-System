-- 교육원 요청 테이블 생성
CREATE TABLE IF NOT EXISTS institution_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution VARCHAR(255) NOT NULL, -- 기관명
  student_name VARCHAR(255) NOT NULL, -- 학생명
  student_id VARCHAR(255) NOT NULL, -- 학생ID
  contact VARCHAR(20) NOT NULL, -- 연락처
  request_content TEXT, -- 요청사항
  institution_manager_id UUID REFERENCES users(id), -- 교육원 담당자 ID
  matched_customer_id UUID REFERENCES customers(id), -- 매칭된 고객 ID (sales 데이터)
  matched_manager VARCHAR(255), -- 매칭된 담당자
  matched_team_leader VARCHAR(255), -- 매칭된 소속팀장
  is_processed_by_manager BOOLEAN DEFAULT FALSE, -- 담당자 처리 여부
  is_confirmed_by_team_leader BOOLEAN DEFAULT FALSE, -- 소속팀장 확인 여부
  processed_at TIMESTAMP WITH TIME ZONE, -- 담당자 처리 시간
  confirmed_at TIMESTAMP WITH TIME ZONE, -- 소속팀장 확인 시간
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 교육원 담당자 테이블 (기관별 담당자 매핑)
CREATE TABLE IF NOT EXISTS institution_managers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  institution VARCHAR(255) NOT NULL, -- 담당 기관명
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(user_id, institution)
);

-- 인덱스 생성
CREATE INDEX IF NOT EXISTS idx_institution_requests_institution ON institution_requests(institution);
CREATE INDEX IF NOT EXISTS idx_institution_requests_institution_manager ON institution_requests(institution_manager_id);
CREATE INDEX IF NOT EXISTS idx_institution_requests_matched_customer ON institution_requests(matched_customer_id);
CREATE INDEX IF NOT EXISTS idx_institution_managers_user_id ON institution_managers(user_id);
CREATE INDEX IF NOT EXISTS idx_institution_managers_institution ON institution_managers(institution);

-- users 테이블에 교육원 담당자 플래그 추가 (이미 있으면 무시)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'users' AND column_name = 'is_institution_manager'
  ) THEN
    ALTER TABLE users ADD COLUMN is_institution_manager BOOLEAN DEFAULT FALSE;
  END IF;
END $$;

-- RLS 정책 설정
ALTER TABLE institution_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE institution_managers ENABLE ROW LEVEL SECURITY;

-- 교육원 요청 조회 정책 (애플리케이션 사용자를 위해 모든 요청 조회 가능)
CREATE POLICY "모든 사용자는 요청 조회 가능"
  ON institution_requests FOR SELECT
  TO public
  USING (true);

-- 교육원 요청 생성 정책 (모든 사용자 생성 가능)
CREATE POLICY "모든 사용자는 요청 생성 가능"
  ON institution_requests FOR INSERT
  WITH CHECK (true);

-- 교육원 요청 수정 정책 (담당자와 소속팀장만 체크박스 수정 가능)
CREATE POLICY "담당자와 소속팀장은 요청 수정 가능"
  ON institution_requests FOR UPDATE
  USING (
    -- 담당자가 자신의 요청 처리
    (
      EXISTS (
        SELECT 1 FROM customers c
        WHERE c.id = institution_requests.matched_customer_id
        AND c.manager = (SELECT name FROM users WHERE id = auth.uid())
      )
    )
    OR
    -- 소속팀장이 자신의 팀 요청 확인
    (
      EXISTS (
        SELECT 1 FROM customers c
        WHERE c.id = institution_requests.matched_customer_id
        AND c.team = (SELECT team FROM users WHERE id = auth.uid())
      )
    )
  );

-- 교육원 담당자 매핑 조회 정책
CREATE POLICY "교육원 담당자 매핑 조회"
  ON institution_managers FOR SELECT
  USING (
    -- 자신의 매핑만 조회
    user_id = auth.uid()
    OR
    -- 관리자는 모두 조회
    EXISTS (
      SELECT 1 FROM users u
      WHERE u.id = auth.uid()
      AND (u.is_admin = TRUE OR u.is_super_admin = TRUE)
    )
  );

