-- 슈퍼 관리자 계정 생성 SQL
-- 이 스크립트를 Supabase SQL Editor에서 실행하세요

-- 1. 사용자 정보 삽입
INSERT INTO users (
  id,
  email,
  name,
  branch,
  team,
  position_id,
  is_admin,
  is_super_admin,
  created_at,
  updated_at
) VALUES (
  gen_random_uuid(), -- UUID 자동 생성
  'masteradmin@nms.com',
  '시스템 관리자',
  '경영지원본부',
  'IT팀',
  1, -- 최고 관리자 직급
  true,
  true,
  now(),
  now()
);

-- 2. 개인정보 테이블에 기본 레코드 생성
INSERT INTO user_profiles (
  user_id,
  created_at,
  updated_at
) 
SELECT 
  u.id,
  now(),
  now()
FROM users u 
WHERE u.email = 'masteradmin@nms.com';

-- 3. 비밀번호 저장 (비밀번호: Admin123!)
-- 이 해시는 'Admin123!' 비밀번호의 bcrypt 해시입니다
INSERT INTO user_passwords (
  user_id,
  password_hash,
  created_at,
  updated_at
)
SELECT 
  u.id,
  '$2b$10$TeE5ISoJJd4m5Z5Sl0lFQenlPftcVr9jiuqF.GvHJiQWzAsYECJQS', -- AdMin2025!! 해시
  now(),
  now()
FROM users u 
WHERE u.email = 'masteradmin@nms.com';

-- 4. 생성된 계정 정보 확인
SELECT 
  u.id,
  u.email,
  u.name,
  u.branch,
  u.team,
  u.is_admin,
  u.is_super_admin,
  u.created_at
FROM users u 
WHERE u.email = 'masteradmin@nms.com';

-- 계정 정보:
-- 이메일: masteradmin@nms.com
-- 비밀번호: AdMin2025!!
-- 권한: 슈퍼 관리자 (모든 데이터 접근 가능)
