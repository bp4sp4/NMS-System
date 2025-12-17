// todo_boards와 todo_cards 테이블을 생성하는 스크립트
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

// 환경 변수에서 Supabase 설정 가져오기
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Supabase 환경 변수가 설정되지 않았습니다.');
  console.error('NEXT_PUBLIC_SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY를 설정해주세요.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function setupTodoTables() {
  try {
    console.log('Todo 테이블 설정 시작...');
    
    // SQL 파일 읽기
    const sqlPath = path.join(__dirname, 'setup-todo-tables.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    
    // SQL 문을 세미콜론으로 분리
    const statements = sql
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0 && !s.startsWith('--'));
    
    console.log(`총 ${statements.length}개의 SQL 문을 실행합니다...`);
    
    // 각 SQL 문 실행
    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i];
      if (statement.trim()) {
        try {
          // CREATE POLICY 문은 특수 처리 (Supabase는 RPC를 통해 실행)
          if (statement.includes('CREATE POLICY') || statement.includes('CREATE TRIGGER')) {
            console.log(`[${i + 1}/${statements.length}] 정책/트리거 생성 중...`);
            // Supabase에서는 직접 SQL 실행이 제한적이므로 스킵
            // 대신 사용자에게 SQL을 직접 실행하도록 안내
            continue;
          }
          
          const { error } = await supabase.rpc('exec_sql', { sql_query: statement });
          
          if (error) {
            // RPC가 없는 경우 직접 쿼리 시도
            console.log(`[${i + 1}/${statements.length}] SQL 실행 중...`);
            // Supabase JS 클라이언트로는 직접 SQL 실행이 불가능하므로
            // 사용자에게 SQL을 직접 실행하도록 안내
          }
        } catch (err) {
          // CREATE POLICY, TRIGGER 등은 Supabase 대시보드에서 직접 실행 필요
          console.log(`[${i + 1}/${statements.length}] 특수 문은 수동 실행 필요: ${statement.substring(0, 50)}...`);
        }
      }
    }
    
    console.log('\n⚠️  참고: Supabase JS 클라이언트로는 일부 SQL 문을 직접 실행할 수 없습니다.');
    console.log('다음 SQL을 Supabase 대시보드의 SQL Editor에서 직접 실행해주세요:\n');
    console.log('=' .repeat(60));
    console.log(fs.readFileSync(sqlPath, 'utf8'));
    console.log('='.repeat(60));
    console.log('\n실행 방법:');
    console.log('1. Supabase 대시보드 > SQL Editor로 이동');
    console.log('2. 위의 SQL 스크립트를 복사하여 붙여넣기');
    console.log('3. Run 버튼 클릭');
    
  } catch (error) {
    console.error('오류 발생:', error);
    process.exit(1);
  }
}

setupTodoTables();
