const path = require('path');

// dotenv를 사용하여 .env 파일 로드
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// Supabase 클라이언트 설정
const { createClient } = require('@supabase/supabase-js');

// 환경 변수에서 Supabase 설정 가져오기
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Supabase 환경 변수가 설정되지 않았습니다.');
  console.error('NEXT_PUBLIC_SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY를 설정해주세요.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function createUserDocumentsBucket() {
  try {
    console.log('user-documents 버킷 생성 시작...');
    
    // 버킷 확인
    const { data: buckets, error: listError } = await supabase.storage.listBuckets();
    if (listError) {
      console.error('버킷 목록 조회 오류:', listError);
      process.exit(1);
    }

    const userDocumentsBucket = buckets?.find(bucket => bucket.id === 'user-documents');
    
    if (userDocumentsBucket) {
      console.log('user-documents 버킷이 이미 존재합니다.');
      return;
    }

    console.log('user-documents 버킷이 존재하지 않습니다. 생성 중...');
    
    // 버킷 생성
    const { data: newBucket, error: createError } = await supabase.storage.createBucket('user-documents', {
      public: true,
      fileSizeLimit: 52428800, // 50MB
      allowedMimeTypes: [
        'image/jpeg',
        'image/png',
        'image/gif',
        'image/webp',
        'image/jpg',
        'application/pdf'
      ]
    });

    if (createError) {
      console.error('버킷 생성 오류:', createError);
      process.exit(1);
    }

    console.log('user-documents 버킷 생성 완료!');
    console.log('버킷 정보:', newBucket);
    
  } catch (error) {
    console.error('오류 발생:', error);
    process.exit(1);
  }
}

createUserDocumentsBucket();

