import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, supabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { deductAnnualLeave } from '@/lib/annualLeave.server';

// GET: 특정 상담게시판 조회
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

    const { data: consultation, error } = await client
      .from('sales_consultations')
      .select(`
        *,
        author:users!sales_consultations_author_id_fkey(
          id, name, email, branch, team,
          user_profiles!user_profiles_user_id_fkey(avatar)
        ),
        assigned_user:users!sales_consultations_assigned_to_fkey(
          id, name, email, branch, team,
          user_profiles!user_profiles_user_id_fkey(avatar)
        ),
        replies:sales_consultation_replies(
          id, 
          content, 
          is_internal, 
          created_at, 
          updated_at,
          author:users(
            id, name, email, branch, team,
            user_profiles!user_profiles_user_id_fkey(avatar)
          )
        ),
        files:sales_consultation_files(
          id, 
          file_name, 
          file_path, 
          file_size, 
          file_type, 
          file_category, 
          created_at,
          uploaded_by:users(id, name, email)
        )
      `)
      .eq('id', id)
      .single();

    if (error) {
      logger.error('상담게시판 조회 오류:', error);
      return NextResponse.json({ error: '상담게시판을 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ consultation });
  } catch (error) {
    logger.error('상담게시판 조회 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

// PUT: 상담게시판 수정
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    console.log('=== PUT API 라우트 진입 ===');
    
    if (!supabaseAdmin) {
      console.error('Supabase admin client not available');
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id } = await params;
    console.log('상담 ID:', id);
    
    const body = await request.json();
    console.log('요청 본문:', body);
    
    const { title, content, assigned_to, category, tags, status, is_public } = body;

    // 업데이트 데이터 준비
    const updateData: any = {
      updated_at: new Date().toISOString()
    };

    if (title) updateData.title = title;
    if (content) updateData.content = content;
    if (assigned_to !== undefined) updateData.assigned_to = assigned_to;
    if (category !== undefined) updateData.category = category;
    
    // tags 처리: 문자열을 배열로 변환
    if (tags) {
      if (typeof tags === 'string') {
        // 쉼표로 구분된 문자열을 배열로 변환
        updateData.tags = tags.split(',').map(tag => tag.trim()).filter(tag => tag.length > 0);
      } else if (Array.isArray(tags)) {
        updateData.tags = tags;
      }
    }
    
    if (status) updateData.status = status;
    if (is_public !== undefined) updateData.is_public = is_public;

    console.log('업데이트 데이터:', updateData);

    // 상태가 'completed'로 변경되는 경우 연차 차감 처리
    if (status === 'completed') {
      try {
        // 기존 상담게시판 정보 조회
        const { data: existingConsultation, error: fetchError } = await supabaseAdmin
          .from('sales_consultations')
          .select('author_id, status')
          .eq('id', id)
          .single();

        if (!fetchError && existingConsultation) {
          // 기존 상태가 'completed'가 아닌 경우에만 연차 차감
          if (existingConsultation.status !== 'completed') {
            logger.log('상담게시판 완료 처리 - 연차 차감 시작:', {
              consultationId: id,
              authorId: existingConsultation.author_id
            });

            const deductResult = await deductAnnualLeave(existingConsultation.author_id, 1);
            
            if (deductResult.success) {
              logger.log('연차 차감 성공:', deductResult.message);
            } else {
              logger.warn('연차 차감 실패:', deductResult.message);
            }
          }
        }
      } catch (error) {
        logger.error('연차 차감 처리 중 오류:', error);
        // 연차 차감 실패해도 상담게시판 상태 변경은 계속 진행
      }
    }

    // RLS를 우회하기 위해 supabaseAdmin 사용
    const { data: consultation, error } = await supabaseAdmin
      .from('sales_consultations')
      .update(updateData)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      console.error('상담게시판 수정 오류:', error);
      return NextResponse.json({ 
        error: '상담게시판 수정에 실패했습니다.',
        details: error.message,
        code: error.code
      }, { status: 500 });
    }

    // 파일 업데이트 처리
    if (body.files && Array.isArray(body.files)) {
      console.log('파일 업데이트 시작:', body.files);
      
      // 현재 데이터베이스의 파일 목록 조회
      const { data: existingFiles, error: fetchError } = await supabaseAdmin
        .from('sales_consultation_files')
        .select('id, file_name, file_path')
        .eq('consultation_id', id);

      if (fetchError) {
        console.error('기존 파일 조회 오류:', fetchError);
      } else {
        console.log('현재 데이터베이스 파일:', existingFiles);
        
        // 삭제된 파일 찾기 (데이터베이스에 있지만 요청에 없는 파일)
        const currentFileIds = body.files.map((file: any) => file.id).filter(Boolean);
        const filesToDelete = existingFiles?.filter(dbFile => 
          !currentFileIds.includes(dbFile.id)
        ) || [];

        console.log('삭제할 파일:', filesToDelete);

        // 삭제된 파일들을 데이터베이스에서 제거
        if (filesToDelete.length > 0) {
          const deleteIds = filesToDelete.map(file => file.id);
          const { error: deleteError } = await supabaseAdmin
            .from('sales_consultation_files')
            .delete()
            .in('id', deleteIds);

          if (deleteError) {
            console.error('파일 삭제 오류:', deleteError);
          } else {
            console.log('파일 삭제 성공:', deleteIds);
          }
        }

        // 새로 추가된 파일들 찾기 (요청에 있지만 데이터베이스에 없는 파일)
        const existingFileIds = existingFiles?.map(file => file.id) || [];
        const newFiles = body.files.filter((file: any) => 
          !file.id || !existingFileIds.includes(file.id)
        );

        console.log('새로 추가할 파일:', newFiles);

        // 새 파일들 추가
        if (newFiles.length > 0) {
          const fileData = newFiles.map((file: any) => ({
            consultation_id: id,
            file_name: file.file_name || file.name,
            file_path: file.file_path || file.path,
            file_size: file.file_size || file.size,
            file_type: file.file_type || file.type,
            file_category: file.file_category || 'other',
            uploaded_by: file.uploaded_by || null
          }));

          console.log('새 파일 데이터:', fileData);

          const { error: fileError } = await supabaseAdmin
            .from('sales_consultation_files')
            .insert(fileData);

          if (fileError) {
            console.error('파일 추가 오류:', fileError);
          } else {
            console.log('파일 추가 성공');
          }
        }
      }
    }

    console.log('수정 성공:', consultation);
    return NextResponse.json({ consultation });
  } catch (error) {
    console.error('PUT API 오류:', error);
    return NextResponse.json({ 
      error: 'PUT 요청 처리 중 오류가 발생했습니다.',
      details: error instanceof Error ? error.message : '알 수 없는 오류'
    }, { status: 500 });
  }
}

// DELETE: 상담게시판 삭제
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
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

    // 기존 상담게시판 조회하여 권한 확인
    const { data: existingConsultation, error: fetchError } = await supabaseAdmin
      .from('sales_consultations')
      .select('author_id')
      .eq('id', id)
      .single();

    if (fetchError) {
      return NextResponse.json({ error: '상담게시판을 찾을 수 없습니다.' }, { status: 404 });
    }

    // 권한 확인: 작성자만 삭제 가능
    if (existingConsultation.author_id !== userId) {
      return NextResponse.json({ error: '삭제 권한이 없습니다.' }, { status: 403 });
    }

    const { error } = await supabaseAdmin
      .from('sales_consultations')
      .delete()
      .eq('id', id);

    if (error) {
      logger.error('상담게시판 삭제 오류:', error);
      return NextResponse.json({ error: '상담게시판 삭제에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ message: '상담게시판이 삭제되었습니다.' });
  } catch (error) {
    logger.error('상담게시판 삭제 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
