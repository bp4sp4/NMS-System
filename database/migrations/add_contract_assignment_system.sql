-- 전자계약 할당 시스템 마이그레이션
-- 실행 방법: Supabase 대시보드의 SQL Editor에서 실행

-- 1. contracts 테이블 확장
-- 기존 컬럼이 있는지 확인 후 추가
DO $$ 
BEGIN
  -- assigned_to 컬럼 추가
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'contracts' AND column_name = 'assigned_to'
  ) THEN
    ALTER TABLE contracts 
    ADD COLUMN assigned_to UUID REFERENCES users(id) ON DELETE SET NULL;
  END IF;

  -- assigned_by 컬럼 추가
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'contracts' AND column_name = 'assigned_by'
  ) THEN
    ALTER TABLE contracts 
    ADD COLUMN assigned_by UUID REFERENCES users(id) ON DELETE SET NULL;
  END IF;

  -- status 컬럼이 없거나 다른 타입이면 추가/수정
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'contracts' AND column_name = 'status'
  ) THEN
    ALTER TABLE contracts 
    ADD COLUMN status VARCHAR(20) DEFAULT 'draft';
  END IF;

  -- submitted_at 컬럼 추가
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'contracts' AND column_name = 'submitted_at'
  ) THEN
    ALTER TABLE contracts 
    ADD COLUMN submitted_at TIMESTAMP;
  END IF;
END $$;

-- 인덱스 생성
CREATE INDEX IF NOT EXISTS idx_contracts_assigned_to ON contracts(assigned_to);
CREATE INDEX IF NOT EXISTS idx_contracts_assigned_by ON contracts(assigned_by);
CREATE INDEX IF NOT EXISTS idx_contracts_status ON contracts(status);

-- 2. contract_assignments 테이블 생성
CREATE TABLE IF NOT EXISTS contract_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  assigned_to UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'rejected')),
  assigned_at TIMESTAMP DEFAULT NOW(),
  completed_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- 인덱스 생성
CREATE INDEX IF NOT EXISTS idx_assignments_contract ON contract_assignments(contract_id);
CREATE INDEX IF NOT EXISTS idx_assignments_user ON contract_assignments(assigned_to);
CREATE INDEX IF NOT EXISTS idx_assignments_status ON contract_assignments(status);
CREATE INDEX IF NOT EXISTS idx_assignments_assigned_by ON contract_assignments(assigned_by);

-- updated_at 자동 업데이트 트리거 함수
CREATE OR REPLACE FUNCTION update_contract_assignments_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 트리거 생성
DROP TRIGGER IF EXISTS trigger_update_contract_assignments_updated_at ON contract_assignments;
CREATE TRIGGER trigger_update_contract_assignments_updated_at
  BEFORE UPDATE ON contract_assignments
  FOR EACH ROW
  EXECUTE FUNCTION update_contract_assignments_updated_at();

-- 3. RLS (Row Level Security) 정책 설정
-- contract_assignments 테이블에 RLS 활성화
ALTER TABLE contract_assignments ENABLE ROW LEVEL SECURITY;

-- 기존 정책 삭제 (있는 경우)
DROP POLICY IF EXISTS "Users can view their own contract assignments" ON contract_assignments;
DROP POLICY IF EXISTS "Management support can view all assignments" ON contract_assignments;
DROP POLICY IF EXISTS "Admins can create assignments" ON contract_assignments;
DROP POLICY IF EXISTS "Users can update their own assignment status" ON contract_assignments;

-- 정책: 본인에게 할당된 계약서만 조회 가능
CREATE POLICY "Users can view their own contract assignments"
  ON contract_assignments
  FOR SELECT
  USING (assigned_to::text = auth.uid()::text);

-- 정책: 경영지원본부는 모든 할당 조회 가능
CREATE POLICY "Management support can view all assignments"
  ON contract_assignments
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM users 
      WHERE users.id::text = auth.uid()::text 
      AND users.branch = '경영지원본부'
    )
  );

-- 정책: 관리자는 할당 생성 가능
CREATE POLICY "Admins can create assignments"
  ON contract_assignments
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM users 
      WHERE users.id::text = auth.uid()::text 
      AND (users.branch = '경영지원본부' OR users.is_admin = true OR users.is_super_admin = true)
    )
  );

-- 정책: 본인은 자신의 할당 상태만 업데이트 가능
CREATE POLICY "Users can update their own assignment status"
  ON contract_assignments
  FOR UPDATE
  USING (assigned_to::text = auth.uid()::text)
  WITH CHECK (assigned_to::text = auth.uid()::text);

-- 4. 뷰 생성 (편의를 위한 조인 뷰)
CREATE OR REPLACE VIEW contract_assignments_view AS
SELECT 
  ca.id,
  ca.contract_id,
  ca.assigned_to,
  ca.assigned_by,
  ca.status,
  ca.assigned_at,
  ca.completed_at,
  ca.created_at,
  ca.updated_at,
  c.title as contract_title,
  c.template_id,
  c.form_data,
  c.rendered_content,
  u_assigned.name as assigned_to_name,
  u_assigned.email as assigned_to_email,
  u_assigned.branch as assigned_to_branch,
  u_assigner.name as assigned_by_name,
  u_assigner.email as assigned_by_email
FROM contract_assignments ca
LEFT JOIN contracts c ON c.id = ca.contract_id
LEFT JOIN users u_assigned ON u_assigned.id = ca.assigned_to
LEFT JOIN users u_assigner ON u_assigner.id = ca.assigned_by;

-- 뷰에 대한 RLS 정책
ALTER VIEW contract_assignments_view SET (security_invoker = true);

-- 5. 함수: 계약서 할당
CREATE OR REPLACE FUNCTION assign_contract_to_users(
  p_template_id UUID,
  p_user_ids UUID[],
  p_title TEXT,
  p_assigned_by UUID
)
RETURNS TABLE(contract_id UUID, assignment_id UUID) AS $$
DECLARE
  v_contract_id UUID;
  v_user_id UUID;
  v_assignment_id UUID;
BEGIN
  -- 계약서 생성
  INSERT INTO contracts (
    template_id,
    title,
    status,
    assigned_by,
    form_data,
    rendered_content,
    created_at,
    updated_at
  )
  SELECT 
    p_template_id,
    p_title,
    'pending',
    p_assigned_by,
    '{}'::jsonb,
    '',
    NOW(),
    NOW()
  RETURNING id INTO v_contract_id;

  -- 각 사용자에게 할당
  FOREACH v_user_id IN ARRAY p_user_ids
  LOOP
    INSERT INTO contract_assignments (
      contract_id,
      assigned_to,
      assigned_by,
      status,
      assigned_at
    )
    VALUES (
      v_contract_id,
      v_user_id,
      p_assigned_by,
      'pending',
      NOW()
    )
    RETURNING id INTO v_assignment_id;

    -- 결과 반환
    contract_id := v_contract_id;
    assignment_id := v_assignment_id;
    RETURN NEXT;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
