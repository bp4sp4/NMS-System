import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, supabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// GET: 상담게시판 파일 목록 조회
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // supabaseAdmin이 없으면 일반 supabase 클라이언트 사용
    const client = supabaseAdmin || supabase;
    
    if (!client) {
      logger.error('Supabase client not available');
      return NextResponse.json({ error: 'Supabase client not available' }, { status: 500 });
    }

    const { id } = await params;

    const { data: files, error } = await client
      .from('sales_consultation_files')
      .select(`
        *,
        uploaded_by:users(id, name, email)
      `)
      .eq('consultation_id', id)
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('파일 조회 오류:', error);
      return NextResponse.json({ error: '파일을 불러오는 중 오류가 발생했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ files: files || [] });
  } catch (error) {
    logger.error('파일 조회 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

// POST: 상담게시판 파일 업로드
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // supabaseAdmin이 없으면 일반 supabase 클라이언트 사용
    const client = supabaseAdmin || supabase;
    
    if (!client) {
      logger.error('Supabase client not available');
      return NextResponse.json({ error: 'Supabase client not available' }, { status: 500 });
    }

    // 쿠키에서 사용자 정보 확인
    const cookies = request.headers.get('cookie');
    let userId: string | null = null;
    
    if (cookies) {
      const cookieArray = cookies.split(';');
      for (const cookie of cookieArray) {
        const [name, value] = cookie.trim().split('=');
        if (name === 'userId') {
          userId = decodeURIComponent(value);
        }
      }
    }
    
    if (!userId) {
      return NextResponse.json({ error: '사용자 정보가 없습니다.' }, { status: 401 });
    }

    const { id } = await params;

    // 상담게시판 존재 확인
    const { data: consultation, error: consultationError } = await client
      .from('sales_consultations')
      .select('id')
      .eq('id', id)
      .single();

    if (consultationError || !consultation) {
      return NextResponse.json({ error: '상담게시판을 찾을 수 없습니다.' }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File;
    const fileCategory = formData.get('file_category') as string || 'other';

    logger.info('파일 업로드 요청:', {
      fileName: file?.name,
      fileSize: file?.size,
      fileType: file?.type,
      fileCategory,
      consultationId: id
    });

    if (!file) {
      return NextResponse.json({ error: '파일이 선택되지 않았습니다.' }, { status: 400 });
    }

    // 파일 크기 제한 (10MB)
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: '파일 크기는 10MB를 초과할 수 없습니다.' }, { status: 400 });
    }

    // 파일 타입 확인
    const allowedTypes = [
      'image/jpeg', 'image/png', 'image/gif', 'image/webp',
      'audio/mpeg', 'audio/wav', 'audio/mp3', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/amr', 'audio/x-m4a',
      'application/pdf', 'text/plain',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ];

    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({ error: '지원하지 않는 파일 형식입니다.' }, { status: 400 });
    }

    // 파일명 생성 (타임스탬프 + 안전한 파일명)
    const timestamp = Date.now();
    // 한글 및 특수문자를 안전한 형태로 변환
    const safeFileName = file.name
      .replace(/[^\w\-_.]/g, '_') // 한글, 특수문자를 _로 변환
      .replace(/_+/g, '_') // 연속된 _를 하나로 변환
      .replace(/^_|_$/g, '') // 앞뒤 _ 제거
      .substring(0, 100); // 파일명 길이 제한
    
    // 파일명이 비어있으면 기본값 사용
    const finalFileName = safeFileName || 'file';
    const fileName = `${timestamp}_${finalFileName}`;
    const filePath = `sales-consultations/${id}/${fileName}`;
    
    logger.info('파일명 변환:', { 
      originalName: file.name, 
      safeFileName: finalFileName, 
      fileName, 
      filePath 
    });

    // Storage 버킷 존재 확인
    const { data: buckets, error: bucketsError } = await client.storage.listBuckets();
    if (bucketsError) {
      logger.error('Storage 버킷 조회 오류:', bucketsError);
      return NextResponse.json({ error: `Storage 버킷 조회 실패: ${bucketsError.message}` }, { status: 500 });
    }
    
    let consultationBucket = buckets?.find(bucket => bucket.id === 'consultation-files');
    if (!consultationBucket) {
      logger.info('consultation-files 버킷이 존재하지 않습니다. 생성 시도...');
      
      // 버킷 생성 시도
      const { data: newBucket, error: createError } = await client.storage.createBucket('consultation-files', {
        public: true,
        fileSizeLimit: 10485760, // 10MB
        allowedMimeTypes: [
          'image/jpeg',
          'image/png', 
          'image/gif',
          'image/webp',
          'audio/mpeg',
          'audio/wav',
          'audio/mp3',
          'audio/ogg',
          'audio/mp4',
          'audio/aac',
          'audio/amr',
          'application/pdf',
          'text/plain',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        ]
      });

      if (createError) {
        logger.error('버킷 생성 오류:', createError);
        return NextResponse.json({ error: `버킷 생성 실패: ${createError.message}` }, { status: 500 });
      }

      consultationBucket = newBucket as any;
      logger.info('consultation-files 버킷 생성 완료:', { consultationBucket });
    }
    
    logger.info('Storage 버킷 확인 완료:', { bucket: consultationBucket });

    // M4A 파일의 경우 Supabase Storage에서 지원하는 MIME 타입으로 변환
    let uploadFile = file;
    logger.info('원본 파일 타입:', file.type);
    if (file.type === 'audio/x-m4a') {
      // M4A 파일을 audio/mpeg 타입으로 변환하여 업로드
      const blob = new Blob([file], { type: 'audio/mpeg' });
      uploadFile = new File([blob], file.name, { type: 'audio/mpeg' });
      logger.info('M4A 파일을 audio/mpeg로 변환:', uploadFile.type);
    }

    // Supabase Storage에 파일 업로드
    logger.info('Storage 업로드 시작:', { filePath, fileName: file.name });
    const { data: uploadData, error: uploadError } = await client.storage
      .from('consultation-files')
      .upload(filePath, uploadFile);

    if (uploadError) {
      logger.error('파일 업로드 오류:', uploadError);
      return NextResponse.json({ error: `파일 업로드에 실패했습니다: ${uploadError.message}` }, { status: 500 });
    }

    logger.info('Storage 업로드 성공:', { uploadData });

    // 데이터베이스에 파일 정보 저장 (원본 파일명 유지)
    const fileData = {
      consultation_id: id,
      file_name: file.name, // 원본 파일명 유지
      file_path: filePath, // Storage 경로 (안전한 파일명)
      file_size: file.size,
      file_type: file.type,
      file_category: fileCategory,
      uploaded_by: userId
    };

    logger.info('데이터베이스 저장 시작:', { fileData });
    const { data: savedFile, error: saveError } = await client
      .from('sales_consultation_files')
      .insert(fileData)
      .select(`
        *,
        uploaded_by:users(id, name, email)
      `)
      .single();

    if (saveError) {
      logger.error('파일 정보 저장 오류:', saveError);
      // 업로드된 파일 삭제
      await client.storage
        .from('consultation-files')
        .remove([filePath]);
      return NextResponse.json({ error: `파일 정보 저장에 실패했습니다: ${saveError.message}` }, { status: 500 });
    }

    logger.info('파일 저장 성공:', { savedFile });

    return NextResponse.json({ file: savedFile });
  } catch (error) {
    logger.error('파일 업로드 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
