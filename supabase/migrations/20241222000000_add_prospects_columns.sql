-- prospects 테이블에 제휴시설과 기타사항 컬럼 추가

-- inflow_path 컬럼 추가 (제휴시설)
ALTER TABLE prospects 
ADD COLUMN IF NOT EXISTS inflow_path TEXT DEFAULT '기타';

-- notes 컬럼 추가 (기타사항/특이사항)
ALTER TABLE prospects 
ADD COLUMN IF NOT EXISTS notes TEXT;

-- 기존 데이터에 기본값 설정
UPDATE prospects 
SET inflow_path = '기타' 
WHERE inflow_path IS NULL;

-- 컬럼에 코멘트 추가
COMMENT ON COLUMN prospects.inflow_path IS '제휴시설/유입경로 (맘카페, 당근, 블로그, 기타)';
COMMENT ON COLUMN prospects.notes IS '기타사항/특이사항';
