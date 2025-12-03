const fs = require('fs');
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

async function uploadProgram() {
  try {
    // 프로그램 파일 경로
    const programFilePath = path.join(__dirname, '..', 'public', 'downloads', 'Alert Electron 1.0.0.exe.zip');
    
    if (!fs.existsSync(programFilePath)) {
      console.error('프로그램 파일을 찾을 수 없습니다:', programFilePath);
      console.error('public/downloads/ 폴더에 프로그램 파일을 배치해주세요.');
      process.exit(1);
    }

    console.log('프로그램 파일 읽는 중:', programFilePath);
    const fileBuffer = fs.readFileSync(programFilePath);
    
    // 버킷 확인 및 생성
    const { data: buckets, error: listError } = await supabase.storage.listBuckets();
    if (listError) {
      console.error('버킷 목록 조회 오류:', listError);
      process.exit(1);
    }

    const programsBucket = buckets?.find(bucket => bucket.id === 'programs');
    
    if (!programsBucket) {
      console.log('programs 버킷이 존재하지 않습니다. 생성 중...');
      
      // 버킷 생성 (파일 크기 제한 없음 또는 매우 큰 값)
      const { data: newBucket, error: createError } = await supabase.storage.createBucket('programs', {
        public: true,
        // fileSizeLimit을 설정하지 않으면 Supabase 기본 제한 사용
        // 또는 매우 큰 값으로 설정 (예: 500MB)
        allowedMimeTypes: [
          'application/x-msdownload',
          'application/octet-stream',
          'application/zip',
          'application/x-zip-compressed'
        ]
      });

      if (createError) {
        console.error('버킷 생성 오류:', createError);
        process.exit(1);
      }

      console.log('programs 버킷 생성 완료');
    } else {
      console.log('programs 버킷이 이미 존재합니다.');
    }

    // 파일명 설정 (압축 파일이면 압축 해제 후 .exe로 업로드하거나, 그대로 업로드)
    // 현재는 zip 파일이므로, 압축 해제가 필요하면 별도 처리가 필요합니다.
    // 여기서는 zip 파일을 그대로 업로드하거나, 실제 .exe 파일이 있으면 그것을 업로드합니다.
    
    // 실제 .exe 파일이 있는지 확인
    const exeFilePath = path.join(__dirname, '..', 'public', 'downloads', 'nms-program.exe');
    let uploadFilePath = programFilePath;
    let uploadFileName = 'nms-program.exe.zip';
    
    if (fs.existsSync(exeFilePath)) {
      uploadFilePath = exeFilePath;
      uploadFileName = 'nms-program.exe';
      console.log('실제 .exe 파일을 찾았습니다. .exe 파일을 업로드합니다.');
    } else {
      console.log('zip 파일을 업로드합니다. (압축 해제 후 .exe 파일을 업로드하려면 수동으로 압축 해제 후 다시 실행하세요)');
    }

    const fileBufferToUpload = fs.readFileSync(uploadFilePath);
    const mimeType = uploadFileName.endsWith('.exe') 
      ? 'application/x-msdownload' 
      : 'application/zip';

    console.log('Supabase Storage에 파일 업로드 중...');
    console.log('파일명:', uploadFileName);
    console.log('파일 크기:', (fileBufferToUpload.length / 1024 / 1024).toFixed(2), 'MB');

    // Supabase Storage에 파일 업로드
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from('programs')
      .upload(uploadFileName, fileBufferToUpload, {
        contentType: mimeType,
        upsert: true, // 기존 파일이 있으면 덮어쓰기
      });

    if (uploadError) {
      console.error('파일 업로드 오류:', uploadError);
      process.exit(1);
    }

    console.log('파일 업로드 완료!');
    console.log('업로드 경로:', uploadData.path);

    // 공개 URL 확인
    const { data: urlData } = supabase.storage
      .from('programs')
      .getPublicUrl(uploadFileName);

    console.log('공개 URL:', urlData.publicUrl);
    console.log('\n✅ 프로그램 파일 업로드가 완료되었습니다!');
    console.log('온보딩 페이지에서 다운로드 기능을 사용할 수 있습니다.');

  } catch (error) {
    console.error('프로그램 업로드 중 오류 발생:', error);
    process.exit(1);
  }
}

uploadProgram();

