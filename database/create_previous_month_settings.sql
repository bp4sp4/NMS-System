-- 전월처리 설정 테이블 생성
CREATE TABLE IF NOT EXISTS previous_month_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_month INTEGER NOT NULL CHECK (target_month >= 1 AND target_month <= 12),
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 인덱스 생성
CREATE INDEX IF NOT EXISTS idx_previous_month_settings_is_active ON previous_month_settings(is_active);

-- RLS 정책 (선택사항 - 필요시 활성화)
-- ALTER TABLE previous_month_settings ENABLE ROW LEVEL SECURITY;

-- RLS 정책: 모든 사용자가 조회 가능 (필요시 수정)
-- CREATE POLICY "Anyone can view previous month settings" ON previous_month_settings FOR SELECT USING (true);

-- RLS 정책: 서버 측에서만 삽입/수정 가능 (API를 통해서만)
-- CREATE POLICY "Only service role can modify previous month settings" ON previous_month_settings FOR ALL WITH CHECK (true);

COMMENT ON TABLE previous_month_settings IS '전월처리 설정 테이블';
COMMENT ON COLUMN previous_month_settings.target_month IS '전월처리 대상 월 (1-12)';
COMMENT ON COLUMN previous_month_settings.is_active IS '전월처리 활성화 여부';

