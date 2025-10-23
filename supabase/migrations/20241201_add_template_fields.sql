-- 팝업 테이블에 템플릿 필드 추가
ALTER TABLE popups ADD COLUMN IF NOT EXISTS template_type VARCHAR(50) DEFAULT 'default';
ALTER TABLE popups ADD COLUMN IF NOT EXISTS template_image TEXT;
