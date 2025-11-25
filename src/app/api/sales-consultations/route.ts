import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, supabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// GET: 상담게시판 목록 조회
export async function GET(request: NextRequest) {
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
    let userBranch: string | null = null;
    let isSuperAdmin: boolean = false;
    
    if (cookies) {
      const cookieArray = cookies.split(';');
      for (const cookie of cookieArray) {
        const [name, value] = cookie.trim().split('=');
        if (name === 'userId') {
          userId = decodeURIComponent(value);
        } else if (name === 'userBranch') {
          userBranch = decodeURIComponent(value);
        }
      }
    }
    
    // 슈퍼 관리자 확인
    if (userId) {
      const { data: userData } = await client
        .from('users')
        .select('is_super_admin')
        .eq('id', userId)
        .single();
      
      isSuperAdmin = userData?.is_super_admin === true;
    }
    
    logger.log('상담게시판 조회 - 사용자 정보:', { userId, userBranch, isSuperAdmin });
    
    if (!userId || !userBranch) {
      return NextResponse.json({ error: '사용자 정보가 없습니다.' }, { status: 401 });
    }

    // URL 파라미터에서 필터링 옵션 확인
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const assignedTo = url.searchParams.get('assigned_to');
    const category = url.searchParams.get('category');
    const authorId = url.searchParams.get('author_id');
    const search = url.searchParams.get('search');
    const page = parseInt(url.searchParams.get('page') || '1');
    const limit = parseInt(url.searchParams.get('limit') || '10');
    const offset = (page - 1) * limit;

    let query = client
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
          id, content, is_internal, created_at, 
          author:users(
            id, name, email,
            user_profiles!user_profiles_user_id_fkey(avatar)
          )
        ),
        files:sales_consultation_files(id, file_name, file_path, file_type, file_category, created_at)
      `)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    
    // 슈퍼 관리자가 아니면 자신 관련 데이터만 조회
    if (!isSuperAdmin) {
      query = query.or(`author_id.eq.${userId},assigned_to.eq.${userId}`);
    }

    // 필터링 적용
    if (status) {
      query = query.eq('status', status);
    }
    if (category) {
      query = query.eq('category', category);
    }
    
    // 검색 기능 추가
    if (search && search.trim()) {
      query = query.or(`title.ilike.%${search}%,content.ilike.%${search}%`);
    }

    const { data: consultations, error } = await query;
    
    if (error) {
      logger.error('상담게시판 조회 오류:', error);
      return NextResponse.json({ error: '상담게시판을 불러오는 중 오류가 발생했습니다.' }, { status: 500 });
    }

    // 전체 개수 조회 - 슈퍼 관리자는 모든 데이터, 일반 사용자는 자신 관련 데이터만
    let countQuery = client
      .from('sales_consultations')
      .select('id', { count: 'exact', head: true });
    
    if (!isSuperAdmin) {
      countQuery = countQuery.or(`author_id.eq.${userId},assigned_to.eq.${userId}`);
    }

    if (status) {
      countQuery = countQuery.eq('status', status);
    }
    if (category) {
      countQuery = countQuery.eq('category', category);
    }
    if (search && search.trim()) {
      countQuery = countQuery.or(`title.ilike.%${search}%,content.ilike.%${search}%`);
    }

    const { count } = await countQuery;

    return NextResponse.json({
      consultations: consultations || [],
      pagination: {
        page,
        limit,
        total: count || 0,
        totalPages: Math.ceil((count || 0) / limit)
      }
    });
  } catch (error) {
    logger.error('상담게시판 조회 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

// POST: 상담게시판 글 작성
export async function POST(request: NextRequest) {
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
    let userBranch: string | null = null;
    
    if (cookies) {
      const cookieArray = cookies.split(';');
      for (const cookie of cookieArray) {
        const [name, value] = cookie.trim().split('=');
        if (name === 'userId') {
          userId = decodeURIComponent(value);
        } else if (name === 'userBranch') {
          userBranch = decodeURIComponent(value);
        }
      }
    }
    
    if (!userId) {
      return NextResponse.json({ error: '사용자 정보가 없습니다.' }, { status: 401 });
    }

    const body = await request.json();
    const { title, content, assigned_to, category, tags, is_public, author_id, author_branch, author_team } = body;

    logger.log('상담게시판 작성 요청 데이터:', { title, content, assigned_to, category, tags, author_id, author_branch, author_team });

    if (!title || !content) {
      return NextResponse.json({ error: '제목과 내용은 필수입니다.' }, { status: 400 });
    }

    // tags를 배열로 변환
    let tagsArray: string[] = [];
    if (tags && typeof tags === 'string') {
      tagsArray = tags.split(',').map(tag => tag.trim()).filter(tag => tag.length > 0);
    } else if (Array.isArray(tags)) {
      tagsArray = tags;
    }

    const consultationData = {
      title,
      content,
      author_id: author_id || userId,
      assigned_to: assigned_to || null,
      category: category || null,
      tags: tagsArray,
      is_public: is_public !== false,
      status: 'pending'
    };

    logger.log('삽입할 상담 데이터:', consultationData);

    const { data: consultation, error } = await client
      .from('sales_consultations')
      .insert(consultationData)
      .select('*')
      .single();

    logger.log('상담 삽입 결과:', { consultation, error });
    
    if (error) {
      logger.error('상담 삽입 상세 오류:', {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint
      });
    }

    if (error) {
      logger.error('상담게시판 작성 오류:', error);
      return NextResponse.json({ 
        error: '상담게시판 작성에 실패했습니다.',
        details: error.message,
        code: error.code
      }, { status: 500 });
    }

    // 주의: Electron 앱은 주기적으로 /api/notifications를 폴링하여 알림을 받습니다
    // 웹에서 직접 Electron 앱으로 보내는 것이 아니라, Electron 앱이 새 요청을 감지합니다

    return NextResponse.json({ consultation });
  } catch (error) {
    logger.error('상담게시판 작성 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

// DELETE: 상담게시판 글 삭제
export async function DELETE(request: NextRequest) {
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

    const url = new URL(request.url);
    const consultationId = url.pathname.split('/').pop();

    if (!consultationId) {
      return NextResponse.json({ error: '상담 ID가 필요합니다.' }, { status: 400 });
    }

    // 상담 작성자인지 확인
    const { data: consultation, error: fetchError } = await client
      .from('sales_consultations')
      .select('author_id')
      .eq('id', consultationId)
      .single();

    if (fetchError) {
      logger.error('상담 조회 오류:', fetchError);
      return NextResponse.json({ error: '상담을 찾을 수 없습니다.' }, { status: 404 });
    }

    if (consultation.author_id !== userId) {
      return NextResponse.json({ error: '삭제 권한이 없습니다.' }, { status: 403 });
    }

    // 상담 삭제
    const { error } = await client
      .from('sales_consultations')
      .delete()
      .eq('id', consultationId);

    if (error) {
      logger.error('상담 삭제 오류:', error);
      return NextResponse.json({ error: '상담 삭제에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ message: '상담이 삭제되었습니다.' });
  } catch (error) {
    logger.error('상담 삭제 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
