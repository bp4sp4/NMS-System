-- 고객 수정 로그 테이블 생성
CREATE TABLE IF NOT EXISTS customer_edit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  edited_by UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
  edited_by_name TEXT NOT NULL,
  edited_by_branch TEXT,
  edited_by_team TEXT,
  edited_fields JSONB, -- 변경된 필드만 저장: {field_name: {old: value, new: value}}
  previous_value JSONB, -- 전체 이전 데이터
  new_value JSONB, -- 전체 새 데이터
  edited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 인덱스 생성 (조회 성능 향상)
CREATE INDEX IF NOT EXISTS idx_customer_edit_logs_customer_id ON customer_edit_logs(customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_edit_logs_edited_by ON customer_edit_logs(edited_by);
CREATE INDEX IF NOT EXISTS idx_customer_edit_logs_edited_at ON customer_edit_logs(edited_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_edit_logs_created_at ON customer_edit_logs(created_at DESC);

-- RLS 정책 (선택사항 - 필요시 활성화)
-- ALTER TABLE customer_edit_logs ENABLE ROW LEVEL SECURITY;

-- RLS 정책: 모든 사용자가 조회 가능 (필요시 수정)
-- CREATE POLICY "Anyone can view edit logs" ON customer_edit_logs FOR SELECT USING (true);

-- RLS 정책: 서버 측에서만 삽입 가능 (API를 통해서만)
-- CREATE POLICY "Only service role can insert edit logs" ON customer_edit_logs FOR INSERT WITH CHECK (true);

COMMENT ON TABLE customer_edit_logs IS '고객 정보 수정 로그 테이블';
COMMENT ON COLUMN customer_edit_logs.edited_fields IS '변경된 필드만 저장: {field_name: {old: value, new: value}}';
COMMENT ON COLUMN customer_edit_logs.previous_value IS '수정 전 전체 데이터';
COMMENT ON COLUMN customer_edit_logs.new_value IS '수정 후 전체 데이터';

