-- 계약서 템플릿 테이블 생성
CREATE TABLE IF NOT EXISTS contract_templates (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    file_data TEXT NOT NULL, -- base64 encoded file data
    file_type VARCHAR(100) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 인덱스 생성
CREATE INDEX IF NOT EXISTS idx_contract_templates_name ON contract_templates(name);
CREATE INDEX IF NOT EXISTS idx_contract_templates_created_at ON contract_templates(created_at);

-- RLS 정책 설정
ALTER TABLE contract_templates ENABLE ROW LEVEL SECURITY;

-- 모든 사용자가 읽을 수 있도록 설정
CREATE POLICY "Anyone can read contract templates" ON contract_templates
    FOR SELECT USING (true);

-- 인증된 사용자만 생성할 수 있도록 설정
CREATE POLICY "Authenticated users can create contract templates" ON contract_templates
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

-- 인증된 사용자만 업데이트할 수 있도록 설정
CREATE POLICY "Authenticated users can update contract templates" ON contract_templates
    FOR UPDATE USING (auth.role() = 'authenticated');

-- 인증된 사용자만 삭제할 수 있도록 설정
CREATE POLICY "Authenticated users can delete contract templates" ON contract_templates
    FOR DELETE USING (auth.role() = 'authenticated');
