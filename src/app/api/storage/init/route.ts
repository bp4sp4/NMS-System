import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, supabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// Storage 버킷 초기화
export async function POST(request: NextRequest) {
  try {
    const client = supabaseAdmin || supabase;
    
    if (!client) {
      logger.error('Supabase client not available');
      return NextResponse.json({ error: 'Supabase client not available' }, { status: 500 });
    }

    // 기존 버킷 확인
    const { data: existingBuckets, error: listError } = await client.storage.listBuckets();
    if (listError) {
      logger.error('버킷 목록 조회 오류:', listError);
      return NextResponse.json({ error: `버킷 목록 조회 실패: ${listError.message}` }, { status: 500 });
    }

    const consultationBucket = existingBuckets?.find(bucket => bucket.id === 'consultation-files');
    
    if (consultationBucket) {
      logger.info('consultation-files 버킷이 이미 존재합니다.');
      return NextResponse.json({ 
        message: 'consultation-files 버킷이 이미 존재합니다.',
        bucket: consultationBucket 
      });
    }

    // 새 버킷 생성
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

    logger.info('consultation-files 버킷 생성 완료:', { newBucket });
    return NextResponse.json({ 
      message: 'consultation-files 버킷이 성공적으로 생성되었습니다.',
      bucket: newBucket 
    });

  } catch (error) {
    logger.error('Storage 초기화 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
