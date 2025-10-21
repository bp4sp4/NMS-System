import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, supabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// 파일 다운로드
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; fileId: string }> }
) {
  try {
    const client = supabaseAdmin || supabase;
    
    if (!client) {
      logger.error('Supabase client not available');
      return NextResponse.json({ error: 'Supabase client not available' }, { status: 500 });
    }

    const { id, fileId } = await params;

    // 파일 정보 조회
    const { data: file, error: fileError } = await client
      .from('sales_consultation_files')
      .select('*')
      .eq('id', fileId)
      .eq('consultation_id', id)
      .single();

    if (fileError || !file) {
      logger.error('파일 조회 오류:', fileError);
      return NextResponse.json({ error: '파일을 찾을 수 없습니다.' }, { status: 404 });
    }

    // Storage에서 파일 다운로드
    const { data: fileData, error: downloadError } = await client.storage
      .from('consultation-files')
      .download(file.file_path);

    if (downloadError) {
      logger.error('파일 다운로드 오류:', downloadError);
      return NextResponse.json({ error: '파일 다운로드에 실패했습니다.' }, { status: 500 });
    }

    // 파일을 ArrayBuffer로 변환
    const arrayBuffer = await fileData.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 응답 헤더 설정
    const headers = new Headers();
    headers.set('Content-Type', file.file_type);
    headers.set('Content-Disposition', `attachment; filename="${encodeURIComponent(file.file_name)}"`);
    headers.set('Content-Length', buffer.length.toString());

    return new NextResponse(buffer, {
      status: 200,
      headers
    });

  } catch (error) {
    logger.error('파일 다운로드 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
