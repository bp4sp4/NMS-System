-- 기존 팝업 테이블이 있으면 삭제
DROP TABLE IF EXISTS popups CASCADE;

-- 팝업 테이블 생성
CREATE TABLE popups (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  template_type VARCHAR(50) DEFAULT 'default',
  template_image TEXT,
  center_image TEXT,
  bottom_title TEXT,
  bottom_subtitle TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 인덱스 생성
CREATE INDEX IF NOT EXISTS idx_popups_active ON popups(is_active);
CREATE INDEX IF NOT EXISTS idx_popups_created_at ON popups(created_at);

-- 업데이트 시간 자동 갱신을 위한 트리거
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_popups_updated_at 
    BEFORE UPDATE ON popups 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

-- RLS (Row Level Security) 정책 설정
ALTER TABLE popups ENABLE ROW LEVEL SECURITY;

-- 모든 사용자가 팝업을 읽을 수 있도록 허용
CREATE POLICY "Allow all users to read popups" ON popups
    FOR SELECT USING (true);

-- 서비스 역할로 팝업 관리 허용 (API에서 사용)
CREATE POLICY "Allow service role to manage popups" ON popups
    FOR ALL USING (auth.role() = 'service_role');

-- 관리자만 팝업을 생성, 수정, 삭제할 수 있도록 허용
CREATE POLICY "Allow admins to manage popups" ON popups
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = auth.uid() 
            AND (users.is_admin = true OR users.is_super_admin = true)
        )
    );
