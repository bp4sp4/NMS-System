// todo-covers 버킷을 public으로 설정하는 스크립트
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

async function setupTodoCoversBucket() {
  try {
    console.log('todo-covers 버킷 설정 시작...');
    
    // 버킷 목록 확인
    const { data: buckets, error: listError } = await supabase.storage.listBuckets();
    if (listError) {
      console.error('버킷 목록 조회 오류:', listError);
      process.exit(1);
    }

    const todoCoversBucket = buckets?.find(bucket => bucket.id === 'todo-covers');
    
    if (!todoCoversBucket) {
      console.log('todo-covers 버킷이 존재하지 않습니다. 생성 중...');
      
      // 버킷 생성 (public: true)
      const { data: newBucket, error: createError } = await supabase.storage.createBucket('todo-covers', {
        public: true,
        fileSizeLimit: 5242880, // 5MB
        allowedMimeTypes: [
          'image/jpeg',
          'image/png',
          'image/gif',
          'image/webp',
          'image/jpg'
        ]
      });

      if (createError) {
        console.error('버킷 생성 오류:', createError);
        process.exit(1);
      }

      console.log('✅ todo-covers 버킷 생성 완료 (public: true)');
      console.log('버킷 정보:', newBucket);
      return;
    }

    console.log('todo-covers 버킷이 이미 존재합니다.');
    console.log('현재 버킷 정보:', {
      id: todoCoversBucket.id,
      name: todoCoversBucket.name,
      public: todoCoversBucket.public
    });

    // 버킷이 public이 아니면 업데이트 시도
    if (!todoCoversBucket.public) {
      console.log('버킷이 public이 아닙니다. public으로 설정 시도...');
      
      // 참고: Supabase Storage API는 버킷의 public 속성을 직접 업데이트하는 메서드를 제공하지 않을 수 있습니다.
      // 이 경우 Supabase 대시보드에서 수동으로 설정해야 합니다.
      console.log('⚠️  Supabase Storage API는 버킷의 public 속성을 직접 변경할 수 없습니다.');
      console.log('📝 다음 단계를 따라주세요:');
      console.log('   1. Supabase 대시보드 > Storage > Buckets로 이동');
      console.log('   2. todo-covers 버킷 클릭');
      console.log('   3. Settings 탭에서 "Public" 토글을 ON으로 설정');
      console.log('   4. 저장');
    } else {
      console.log('✅ 버킷이 이미 public으로 설정되어 있습니다.');
    }
    
  } catch (error) {
    console.error('오류 발생:', error);
    process.exit(1);
  }
}

setupTodoCoversBucket();

