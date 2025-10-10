-- KPI 목표 테이블 생성
CREATE TABLE IF NOT EXISTS kpi_targets (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    type VARCHAR(20) NOT NULL CHECK (type IN ('total', 'branch')),
    name VARCHAR(100) NOT NULL,
    target_amount BIGINT NOT NULL DEFAULT 0,
    current_amount BIGINT NOT NULL DEFAULT 0,
    year INTEGER NOT NULL,
    month INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 인덱스 생성
CREATE INDEX IF NOT EXISTS idx_kpi_targets_type ON kpi_targets(type);
CREATE INDEX IF NOT EXISTS idx_kpi_targets_year_month ON kpi_targets(year, month);

-- 업데이트 시간 자동 갱신 함수
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- 트리거 생성
CREATE TRIGGER update_kpi_targets_updated_at BEFORE UPDATE ON kpi_targets
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 기본 데이터 삽입
INSERT INTO kpi_targets (type, name, target_amount, current_amount, year, month)
VALUES 
    ('total', '전체 매출', 500000000, 340000000, 2025, 1),
    ('branch', 'AIO지점', 50000000, 37500000, 2025, 1),
    ('branch', '위드미지점', 80000000, 68000000, 2025, 1)
ON CONFLICT DO NOTHING;
