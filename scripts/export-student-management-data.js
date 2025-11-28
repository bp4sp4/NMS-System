const XLSX = require('xlsx');
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Supabase credentials not found in environment variables');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function exportStudentManagementData() {
  try {
    console.log('학생관리 데이터 조회 중...');
    
    // 학생관리 데이터 조회
    const { data, error } = await supabase
      .from('customers')
      .select('*')
      .eq('status', '학생관리')
      .order('created_at', { ascending: false });

    if (error) {
      throw error;
    }

    console.log(`총 ${data.length}건의 데이터를 조회했습니다.`);

    // Excel 형식으로 변환할 데이터 준비
    const excelData = data.map((row, index) => ({
      '번호': index + 1,
      'ID': row.id,
      '고객명': row.customer_name || '',
      '담당자': row.manager || '',
      '지점': row.branch || '',
      '팀': row.team || '',
      '기관': row.institution || '',
      '과정분류': row.course_type || '',
      '세부과정': row.detail_course || '',
      '최종학력': row.education || '',
      '지역': row.region || '',
      '세부지역': row.sub_region || '',
      '연락처': row.contact || '',
      '학생ID': row.student_id || '',
      '결제금액': row.payment_amount || 0,
      '수수료': row.commission || 0,
      '이론과목수': row.subject_theory_count || 0,
      '대면과목수': row.subject_face_to_face_count || 0,
      '실습과목수': row.subject_practice_count || 0,
      '결제일자': row.payment_date || '',
      '개강반': row.class_start_date || '',
      '실습예정일': row.practice_scheduled_date || '',
      '유입경로': row.inflow_path || '',
      '특이사항': row.special_note || '',
      '기재사항': row.notes || '',
      '상태': row.status || '',
      '등록일': row.created_at ? new Date(row.created_at).toLocaleDateString('ko-KR') : '',
      '등록시간': row.created_at ? new Date(row.created_at).toLocaleTimeString('ko-KR') : '',
    }));

    // Excel 워크북 생성
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(excelData);

    // 컬럼 너비 설정
    const colWidths = [
      { wch: 6 },   // 번호
      { wch: 36 },  // ID
      { wch: 12 },  // 고객명
      { wch: 10 },  // 담당자
      { wch: 12 },  // 지점
      { wch: 8 },   // 팀
      { wch: 12 },  // 기관
      { wch: 12 },  // 과정분류
      { wch: 15 },  // 세부과정
      { wch: 12 },  // 최종학력
      { wch: 10 },  // 지역
      { wch: 15 },  // 세부지역
      { wch: 15 },  // 연락처
      { wch: 20 },  // 학생ID
      { wch: 12 },  // 결제금액
      { wch: 10 },  // 수수료
      { wch: 10 },  // 이론과목수
      { wch: 10 },  // 대면과목수
      { wch: 10 },  // 실습과목수
      { wch: 12 },  // 결제일자
      { wch: 12 },  // 개강반
      { wch: 15 },  // 실습예정일
      { wch: 10 },  // 유입경로
      { wch: 15 },  // 특이사항
      { wch: 30 },  // 기재사항
      { wch: 10 },  // 상태
      { wch: 12 },  // 등록일
      { wch: 12 },  // 등록시간
    ];
    ws['!cols'] = colWidths;

    // 워크시트를 워크북에 추가
    XLSX.utils.book_append_sheet(wb, ws, '학생관리데이터');

    // 파일명 생성 (현재 날짜 포함)
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0].replace(/-/g, '');
    const filename = `학생관리데이터_${dateStr}.xlsx`;
    const filepath = path.join(__dirname, '..', filename);

    // Excel 파일 저장
    XLSX.writeFile(wb, filepath);

    console.log(`\n✅ Excel 파일이 생성되었습니다: ${filename}`);
    console.log(`📁 저장 위치: ${filepath}`);
    console.log(`📊 총 ${data.length}건의 데이터가 포함되어 있습니다.`);

    // 요약 정보 출력
    const totalAmount = data.reduce((sum, row) => sum + (row.payment_amount || 0), 0);
    const totalCommission = data.reduce((sum, row) => sum + (row.commission || 0), 0);
    
    console.log(`\n📈 요약 정보:`);
    console.log(`   - 총 결제금액: ${totalAmount.toLocaleString('ko-KR')}원`);
    console.log(`   - 총 수수료: ${totalCommission.toLocaleString('ko-KR')}원`);

  } catch (error) {
    console.error('❌ 오류 발생:', error);
    process.exit(1);
  }
}

exportStudentManagementData();

