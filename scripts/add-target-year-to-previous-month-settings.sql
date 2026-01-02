-- 전월처리 설정 테이블에 target_year 컬럼 추가
-- 기존 레코드의 target_year는 NULL로 설정 (자동 계산)

ALTER TABLE previous_month_settings
ADD COLUMN IF NOT EXISTS target_year INTEGER;

-- 기존 레코드의 target_year를 NULL로 설정 (자동 계산)
UPDATE previous_month_settings
SET target_year = NULL
WHERE target_year IS NULL;

COMMENT ON COLUMN previous_month_settings.target_year IS '대상 년도 (NULL이면 현재 년도 기준 자동 계산)';
