-- sales_consultations 테이블에 prospect_id 컬럼 추가 (상담이력 연결용)

-- prospect_id 컬럼 추가
ALTER TABLE sales_consultations 
ADD COLUMN IF NOT EXISTS prospect_id UUID REFERENCES prospects(id) ON DELETE CASCADE;

-- 인덱스 추가 (성능 향상)
CREATE INDEX IF NOT EXISTS idx_sales_consultations_prospect_id ON sales_consultations(prospect_id);

-- 컬럼에 코멘트 추가
COMMENT ON COLUMN sales_consultations.prospect_id IS '가망고객 ID (상담이력 연결용)';
