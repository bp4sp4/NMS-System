import { supabase } from "./supabase";
import { logger } from "./logger";
import { Post, CreatePostData, CreateCommentData } from "@/types/board";

// 파일명에서 MIME 타입을 추론하는 함수
const getMimeTypeFromFileName = (fileName: string): string => {
  const extension = fileName.split(".").pop()?.toLowerCase();

  const mimeTypes: { [key: string]: string } = {
    // 이미지
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    bmp: "image/bmp",
    ico: "image/x-icon",

    // 문서
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    txt: "text/plain",
    rtf: "application/rtf",

    // 압축
    zip: "application/zip",
    rar: "application/x-rar-compressed",
    "7z": "application/x-7z-compressed",
    tar: "application/x-tar",
    gz: "application/gzip",

    // 오디오
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    m4a: "audio/mp4",

    // 비디오
    mp4: "video/mp4",
    avi: "video/x-msvideo",
    mov: "video/quicktime",
    wmv: "video/x-ms-wmv",
    flv: "video/x-flv",
    webm: "video/webm",

    // 기타
    json: "application/json",
    xml: "application/xml",
    csv: "text/csv",
    html: "text/html",
    css: "text/css",
    js: "application/javascript",
    ts: "application/typescript",
  };

  return mimeTypes[extension || ""] || "application/octet-stream";
};

// 사용자가 특정 카테고리에 글을 쓸 수 있는지 확인
export const canWritePost = async (
  userId: string,
  category: string
): Promise<boolean> => {
  try {
    logger.log("권한 확인 시작:", { userId, category });

    // 1. 사용자의 직급과 팀 정보 조회
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("branch, team, position_id")
      .eq("id", userId)
      .single();

    logger.log("사용자 데이터:", userData, "에러:", userError);

    if (userError) {
      logger.error("사용자 정보 조회 실패:", userError);
      return false;
    }

    if (!userData) {
      logger.error("사용자 데이터가 없습니다.");
      return false;
    }

    // 2. 해당 카테고리의 직급별 권한 확인
    logger.log("직급별 권한 쿼리:", {
      category,
      position_id: userData.position_id,
    });

    const { data: positionPermission, error: positionError } = await supabase
      .from("post_category_permissions")
      .select("*")
      .eq("category", category)
      .eq("position_id", userData.position_id)
      .eq("can_write", true)
      .single();

    logger.log("직급별 권한:", positionPermission, "에러:", positionError);

    // 3. 해당 카테고리의 팀별 권한 확인 (특별 권한)
    let teamPermission = null;
    if (userData.team && userData.team.trim() !== "") {
      logger.log("팀별 권한 확인:", { category, team: userData.team });
      const { data, error: teamError } = await supabase
        .from("post_category_permissions")
        .select("*")
        .eq("category", category)
        .eq("team_name", userData.team)
        .eq("can_write", true)
        .single();
      teamPermission = data;
      logger.log("팀별 권한 결과:", teamPermission, "에러:", teamError);
    }

    // 3-1. 지점별 권한 확인 (branch 기반 특별 권한)
    let branchPermission = null;
    if (userData.branch && userData.branch.trim() !== "") {
      logger.log("지점별 권한 확인:", { category, branch: userData.branch });
      const { data, error: branchError } = await supabase
        .from("post_category_permissions")
        .select("*")
        .eq("category", category)
        .eq("team_name", userData.branch)
        .eq("can_write", true)
        .single();
      branchPermission = data;
      logger.log("지점별 권한 결과:", branchPermission, "에러:", branchError);
    }

    // 4. 셋 중 하나라도 만족하면 작성 가능
    const result = !!(positionPermission || teamPermission || branchPermission);
    logger.log("최종 권한 결과:", {
      positionPermission: !!positionPermission,
      teamPermission: !!teamPermission,
      branchPermission: !!branchPermission,
      finalResult: result,
    });

    // 임시: 실장 이상은 모든 카테고리에서 작성 가능하도록 설정
    if (userData.position_id >= 5) {
      logger.log("실장 이상 권한으로 모든 카테고리 작성 허용");
      return true;
    }

    return result;
  } catch (error) {
    logger.error("권한 확인 오류:", error);
    return false;
  }
};

// 사용자가 읽을 수 있는 카테고리 목록 조회
export const getReadableCategories = async (
  userId: string
): Promise<string[]> => {
  try {
    const { data, error } = await supabase
      .from("post_category_permissions")
      .select("category")
      .eq("can_read", true);

    if (error) return [];

    return [...new Set(data.map((item) => item.category))];
  } catch (error) {
    logger.error("읽기 가능 카테고리 조회 오류:", error);
    return [];
  }
};

// 게시글 목록 조회
export const getPostsWithPagination = async (
  category?: string,
  page: number = 1,
  limit: number = 10,
  searchQuery?: string,
  searchType?: string,
  timeFilter?: string
): Promise<{ posts: Post[]; totalCount: number; totalPages: number }> => {
  try {
    const offset = (page - 1) * limit;

    // 1단계: 기본 쿼리 구성
    let query = supabase
      .from("posts")
      .select("*", { count: "exact" })
      .eq("status", "published")
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false });

    // 카테고리 필터
    if (category && category !== "전체") {
      query = query.eq("category", category);
    }

    // 검색 필터
    if (searchQuery && searchQuery.trim()) {
      if (searchType === "제목") {
        query = query.ilike("title", `%${searchQuery}%`);
      } else if (searchType === "내용") {
        query = query.ilike("content", `%${searchQuery}%`);
      } else if (searchType === "작성자") {
        // 작성자 검색을 위해 users 테이블과 조인 필요
        const { data: users } = await supabase
          .from("users")
          .select("id")
          .ilike("name", `%${searchQuery}%`);

        if (users && users.length > 0) {
          query = query.in(
            "author_id",
            users.map((u) => u.id)
          );
        } else {
          // 검색 결과가 없으면 빈 배열 반환
          return { posts: [], totalCount: 0, totalPages: 0 };
        }
      } else {
        // 전체 검색 (제목 + 내용)
        query = query.or(
          `title.ilike.%${searchQuery}%,content.ilike.%${searchQuery}%`
        );
      }
    }

    // 시간 필터
    if (timeFilter && timeFilter !== "전체기간") {
      const now = new Date();
      let startDate: Date;

      switch (timeFilter) {
        case "1일":
          startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
          break;
        case "1주":
          startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          break;
        case "1개월":
          startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          break;
        case "3개월":
          startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
          break;
        default:
          startDate = new Date(0);
      }

      query = query.gte("created_at", startDate.toISOString());
    }

    // 페이징 적용
    query = query.range(offset, offset + limit - 1);

    const { data: postsData, error: postsError, count } = await query;

    if (postsError) {
      logger.error("게시글 조회 오류:", postsError);
      return { posts: [], totalCount: 0, totalPages: 0 };
    }

    if (!postsData || postsData.length === 0) {
      return { posts: [], totalCount: 0, totalPages: 0 };
    }

    // 2단계: 작성자 정보 조회
    const authorIds = [...new Set(postsData.map((post) => post.author_id))];
    const { data: usersData, error: usersError } = await supabase
      .from("users")
      .select("id, name, branch, team, position_id")
      .in("id", authorIds);

    if (usersError) {
      logger.error("사용자 정보 조회 오류:", usersError);
    }

    // 3단계: 직급 마스터 정보 조회
    const positionIds =
      usersData?.map((u) => u.position_id).filter(Boolean) || [];
    const { data: positionMaster, error: masterError } = await supabase
      .from("positions")
      .select("id, name")
      .in("id", positionIds);

    if (masterError) {
      logger.error("직급 정보 조회 오류:", masterError);
    }

    // 4단계: 댓글 수 조회
    const postIds = postsData.map((post) => post.id);
    const { data: commentsData, error: commentsError } = await supabase
      .from("post_comments")
      .select("post_id")
      .in("post_id", postIds);

    if (commentsError) {
      logger.error("댓글 수 조회 오류:", commentsError);
    }

    // 5단계: 좋아요 수 조회
    const { data: likesData, error: likesError } = await supabase
      .from("post_likes")
      .select("post_id")
      .in("post_id", postIds);

    if (likesError) {
      logger.error("좋아요 수 조회 오류:", likesError);
    }

    // 6단계: 조회수 조회 (post_views 테이블이 없으므로 posts 테이블의 view_count 컬럼 사용)
    // const { data: viewsData, error: viewsError } = await supabase
    //   .from("post_views")
    //   .select("post_id")
    //   .in("post_id", postIds);

    // if (viewsError) {
    //   logger.error("조회수 조회 오류:", viewsError);
    // }

    // 7단계: 사용자 프로필 정보 조회 (아바타)
    const profileAuthorIds = [...new Set(postsData.map((post) => post.author_id))];
    const { data: profilesData, error: profilesError } = await supabase
      .from("user_profiles")
      .select("user_id, avatar")
      .in("user_id", profileAuthorIds);

    if (profilesError) {
      logger.error("프로필 정보 조회 오류:", profilesError);
    }

    console.log("getPostsWithPagination - 프로필 데이터:", profilesData);
    console.log("getPostsWithPagination - 프로필 데이터 길이:", profilesData?.length || 0);

    // 8단계: 데이터 조합
    const usersMap = new Map(
      usersData?.map((user) => [
        user.id,
        {
          ...user,
          position_name:
            positionMaster?.find((p) => p.id === user.position_id)?.name ||
            "직급 정보 없음",
        },
      ]) || []
    );

    const profilesMap = new Map(profilesData?.map((profile) => [profile.user_id, profile]) || []);
    console.log("getPostsWithPagination - profilesMap 크기:", profilesMap.size);

    const commentsCountMap = new Map<string, number>();
    commentsData?.forEach((comment) => {
      const count = commentsCountMap.get(comment.post_id) || 0;
      commentsCountMap.set(comment.post_id, count + 1);
    });

    const likesCountMap = new Map<string, number>();
    likesData?.forEach((like) => {
      const count = likesCountMap.get(like.post_id) || 0;
      likesCountMap.set(like.post_id, count + 1);
    });

    // 조회수는 posts 테이블의 view_count 컬럼에서 직접 가져옴
    const viewsCountMap = new Map<string, number>();
    postsData.forEach((post) => {
      viewsCountMap.set(post.id, post.view_count || 0);
    });

    const posts: Post[] = postsData.map((post) => {
      const user = usersMap.get(post.author_id);
      const profile = profilesMap.get(post.author_id);
      console.log(`getPostsWithPagination - 게시글 ${post.id} 매칭:`, {
        author_id: post.author_id,
        user: user,
        profile: profile,
        user_avatar: profile?.avatar
      });
      return {
        ...post,
        user_name: user?.name || "알 수 없음",
        user_branch: user?.branch || "",
        user_team: user?.team || "",
        user_position: user?.position_name || "",
        user_avatar: profile?.avatar || null,
        user_id: post.author_id,
        author_id: post.author_id,
        comment_count: commentsCountMap.get(post.id) || 0,
        like_count: likesCountMap.get(post.id) || 0,
        view_count: viewsCountMap.get(post.id) || 0,
      };
    });

    const totalCount = count || 0;
    const totalPages = Math.ceil(totalCount / limit);

    return { posts, totalCount, totalPages };
  } catch (error) {
    logger.error("게시글 조회 중 오류:", error);
    return { posts: [], totalCount: 0, totalPages: 0 };
  }
};

export const getPosts = async (
  category?: string,
  limit: number = 10,
  offset: number = 0
): Promise<Post[]> => {
  try {
    // 1단계: 기본 게시글 정보 조회
    let query = supabase
      .from("posts")
      .select("*")
      .eq("status", "published")
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (category && category !== "전체") {
      query = query.eq("category", category);
    }

    const { data: postsData, error: postsError } = await query;

    if (postsError) {
      logger.error("게시글 조회 오류:", postsError);
      return [];
    }

    if (!postsData || postsData.length === 0) {
      return [];
    }

    // 2단계: 작성자 정보 조회 (직급 정보 포함)
    const authorIds = [...new Set(postsData.map((post) => post.author_id))];
    const { data: usersData, error: usersError } = await supabase
      .from("users")
      .select("id, name, branch, team, position_id")
      .in("id", authorIds);

    if (usersError) {
      logger.error("사용자 정보 조회 오류:", usersError);
    }

    // 3단계: 직급 마스터 정보 조회
    const positionIds =
      usersData?.map((u) => u.position_id).filter(Boolean) || [];
    const { data: positionMaster, error: masterError } = await supabase
      .from("positions")
      .select("id, name")
      .in("id", positionIds);

    if (masterError) {
      logger.error("직급 마스터 조회 오류:", masterError);
    }

    // 4단계: 사용자 프로필 정보 조회 (아바타) - ID 페이지와 동일한 방식
    const { data: profilesData, error: profilesError } = await supabase
      .from("user_profiles")
      .select("user_id, avatar")
      .in("user_id", authorIds);

    if (profilesError) {
      logger.error("프로필 정보 조회 오류:", profilesError);
    }

    // 5단계: 첨부파일 정보 조회
    const postIds = postsData.map((post) => post.id);

    const { data: attachmentsData, error: attachmentsError } = await supabase
      .from("post_attachments")
      .select("*")
      .in("post_id", postIds);

    if (attachmentsError) {
      logger.error("첨부파일 조회 오류:", attachmentsError);
    }

    // 6단계: 댓글 개수 조회
    const { data: commentsData, error: commentsError } = await supabase
      .from("post_comments")
      .select("post_id, created_at")
      .in("post_id", postIds);

    if (commentsError) {
      logger.error("댓글 조회 오류:", commentsError);
    }

    // 7단계: 좋아요 개수 조회
    const { data: likesData, error: likesError } = await supabase
      .from("post_likes")
      .select("post_id")
      .in("post_id", postIds);

    if (likesError) {
      logger.error("좋아요 조회 오류:", likesError);
    }

    // 8단계: 데이터 매칭 및 변환
    console.log("사용자 데이터:", usersData);
    console.log("프로필 데이터:", profilesData);
    console.log("작성자 ID들:", authorIds);
    console.log("프로필 데이터 길이:", profilesData?.length || 0);
    console.log("프로필 데이터 상세:", profilesData?.map(p => ({ user_id: p.user_id, avatar: p.avatar })));
    
    const usersMap = new Map(usersData?.map((user) => [user.id, user]) || []);
    const profilesMap = new Map(profilesData?.map((profile) => [profile.user_id, profile]) || []);
    const positionNamesMap = new Map(
      positionMaster?.map((pos) => [pos.id, pos.name]) || []
    );
    
    console.log("usersMap 크기:", usersMap.size);
    console.log("profilesMap 크기:", profilesMap.size);
    console.log("profilesMap 키들:", Array.from(profilesMap.keys()));

    // 댓글 개수 계산
    const commentCounts = new Map<string, number>();

    if (commentsData) {
      commentsData.forEach((comment) => {
        const postId = comment.post_id;
        commentCounts.set(postId, (commentCounts.get(postId) || 0) + 1);
      });
    }

    // 좋아요 개수 계산
    const likeCounts = new Map<string, number>();
    if (likesData) {
      likesData.forEach((like) => {
        const postId = like.post_id;
        likeCounts.set(postId, (likeCounts.get(postId) || 0) + 1);
      });
    }

    return postsData.map((post) => {
      const user = usersMap.get(post.author_id);
      const profile = profilesMap.get(post.author_id);
      console.log(`게시글 ${post.id}의 작성자 매칭:`, {
        author_id: post.author_id,
        user: user,
        profile: profile,
        user_avatar: profile?.avatar,
        profilesMap_has_key: profilesMap.has(post.author_id),
        profilesMap_keys: Array.from(profilesMap.keys())
      });
      const positionId = user?.position_id;
      const positionName = positionId ? positionNamesMap.get(positionId) : null;
      const attachments =
        attachmentsData?.filter((att) => att.post_id === post.id) || [];

      const commentCount = commentCounts.get(post.id) || 0;
      const likeCount = likeCounts.get(post.id) || 0;

      // 게시글 작성일 기준으로 1일 이내인지 확인 (N 표시용)
      const oneDayAgo = new Date();
      oneDayAgo.setDate(oneDayAgo.getDate() - 1);
      const isNewPost = new Date(post.created_at) > oneDayAgo;

      return {
        id: post.id,
        title: post.title,
        content: post.content,
        category: post.category,
        is_pinned: post.is_pinned || false,
        created_at: post.created_at,
        updated_at: post.updated_at,
        user_id: post.author_id,
        author_id: post.author_id,
        user_name: user?.name || "알 수 없음",
        user_position: positionName || "직급 미설정",
        user_team: user?.team || "팀 미설정",
        user_avatar: profile?.avatar || null,
        attachments: attachments,
        comments: [], // 댓글은 별도로 조회해야 함
        view_count: post.view_count || 0,
        comment_count: commentCount,
        like_count: likeCount,
        has_new_comments: isNewPost,
      } as Post;
    });
  } catch (error) {
    logger.error("게시글 조회 중 오류:", error);
    return [];
  }
};

// 게시글 작성
export const createPost = async (
  userId: string,
  postData: CreatePostData,
  attachments?: File[]
): Promise<{ success: boolean; postId?: string; error?: string }> => {
  try {
    // 권한 확인
    const hasPermission = await canWritePost(userId, postData.category);
    if (!hasPermission) {
      return {
        success: false,
        error: "해당 카테고리에 글을 쓸 권한이 없습니다.",
      };
    }

    // 1단계: 게시글 작성
    const { data, error } = await supabase
      .from("posts")
      .insert({
        title: postData.title,
        content: postData.content,
        author_id: userId,
        category: postData.category,
        is_pinned: postData.is_pinned || false,
      })
      .select()
      .single();

    if (error) {
      logger.error("게시글 작성 오류:", error);
      return { success: false, error: "게시글 작성에 실패했습니다." };
    }

    // 2단계: 첨부파일 저장 (있는 경우)
    if (attachments && attachments.length > 0) {
      // 현재 인증된 사용자 확인
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();
      logger.log("현재 인증된 사용자:", currentUser?.id);

      try {
        const attachmentData: Array<{
          post_id: string;
          file_name: string;
          file_path: string;
          file_size: number;
          mime_type: string;
          uploaded_by?: string;
        }> = [];

        for (const file of attachments) {
          // 파일명을 안전하게 처리 (한글 제거, 특수문자 제거)
          const safeFileName = file.name
            .replace(/[^\w\s.-]/g, "") // 특수문자 제거
            .replace(/\s+/g, "_") // 공백을 언더스코어로 변경
            .replace(/[가-힣]/g, "") // 한글 제거
            .toLowerCase();

          const fileName = `${Date.now()}-${safeFileName}`;
          const { data: uploadData, error: uploadError } =
            await supabase.storage
              .from("post-attachments")
              .upload(fileName, file);

          if (uploadError) {
            logger.error("파일 업로드 오류:", uploadError);
            continue; // 이 파일은 건너뛰고 다음 파일 처리
          }

          // 공개 URL 생성
          const {
            data: { publicUrl },
          } = supabase.storage.from("post-attachments").getPublicUrl(fileName);

          // uploaded_by 필드를 완전히 제거하고 테스트
          const attachmentRecord = {
            post_id: data.id,
            file_name: file.name,
            file_path: publicUrl,
            file_size: file.size,
            mime_type: file.type || getMimeTypeFromFileName(file.name),
          };

          attachmentData.push(attachmentRecord);
        }

        if (attachmentData.length > 0) {
          const { data: attachmentResult, error: attachmentError } =
            await supabase
              .from("post_attachments")
              .insert(attachmentData)
              .select();

          if (attachmentError) {
            logger.error("첨부파일 저장 오류 상세:", {
              message: attachmentError.message,
              details: attachmentError.details,
              hint: attachmentError.hint,
              code: attachmentError.code,
              fullError: attachmentError,
            });
            // 첨부파일 저장 실패해도 게시글은 성공으로 처리
            logger.warn("첨부파일 저장에 실패했지만 게시글은 작성되었습니다.");
          } else {
            logger.log("첨부파일 저장 성공:", attachmentData.length, "개");
          }
        }
      } catch (error) {
        logger.error("첨부파일 저장 중 예외 발생:", error);
        logger.warn("첨부파일 저장에 실패했지만 게시글은 작성되었습니다.");
      }
    }

    return { success: true, postId: data.id };
  } catch (error) {
    logger.error("게시글 작성 중 오류:", error);
    return { success: false, error: "게시글 작성 중 오류가 발생했습니다." };
  }
};

// 게시글 상세 조회
export const getPostById = async (postId: string): Promise<Post | null> => {
  try {
    // 1단계: 기본 게시글 정보 조회
    const { data: postData, error: postError } = await supabase
      .from("posts")
      .select("*")
      .eq("id", postId)
      .eq("status", "published")
      .single();

    if (postError) {
      logger.error("게시글 상세 조회 오류:", postError);
      return null;
    }

    // 2단계: 작성자 정보 조회 (직급 정보 포함)
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select(
        `
        id, name, branch, team, position_id,
        user_profiles!user_profiles_user_id_fkey(avatar)
      `
      )
      .eq("id", postData.author_id)
      .single();

    if (userError) {
      logger.error("사용자 정보 조회 오류:", userError);
    } else {
      logger.log("게시글 작성자 정보:", userData);
      logger.log("게시글 작성자 user_profiles:", userData?.user_profiles);
      logger.log(
        "게시글 작성자 user_profiles 타입:",
        typeof userData?.user_profiles
      );
      logger.log(
        "게시글 작성자 user_profiles 길이:",
        userData?.user_profiles?.length
      );
      logger.log("게시글 작성자 user_profiles 객체:", userData?.user_profiles);
      logger.log(
        "게시글 작성자 avatar:",
        (userData?.user_profiles as any)?.avatar
      );
    }

    // 3단계: 직급 마스터 정보 조회
    let positionName = null;
    if (userData?.position_id) {
      const { data: masterData, error: masterError } = await supabase
        .from("positions")
        .select("name")
        .eq("id", userData.position_id)
        .single();

      if (masterError) {
        logger.error("직급 마스터 조회 오류:", masterError);
      } else {
        positionName = masterData?.name;
      }
    }

    // 5단계: 첨부파일 정보 조회

    const { data: attachmentsData, error: attachmentsError } = await supabase
      .from("post_attachments")
      .select("*")
      .eq("post_id", postId);

    if (attachmentsError) {
      logger.error("첨부파일 조회 오류:", attachmentsError);
    } else {
    }

    // 6단계: 댓글 데이터 조회 (단순화)

    const { data: commentsData, error: commentsError } = await supabase
      .from("post_comments")
      .select("*")
      .eq("post_id", postId)
      .order("created_at", { ascending: true });

    if (commentsError) {
      logger.error("댓글 조회 오류:", commentsError);
    } else {
      logger.log("댓글 조회 성공:", commentsData);
      // 전체 댓글 테이블 확인
      const { data: allComments, error: allCommentsError } = await supabase
        .from("post_comments")
        .select("*")
        .limit(5);

      if (allCommentsError) {
        logger.error("전체 댓글 조회 오류:", allCommentsError);
      } else {
      }
    }

    // 댓글 정보 정리 (사용자 정보는 별도로 조회)
    const formattedComments: any[] = [];
    if (commentsData) {
      for (const comment of commentsData) {
        try {
          // 각 댓글의 사용자 정보 개별 조회
          const { data: userData, error: userError } = await supabase
            .from("users")
            .select("name, branch, team, position_id")
            .eq("id", comment.user_id)
            .single();

          // 사용자 프로필 정보 별도 조회
          let avatarUrl = null;
          if (!userError && userData) {
            const { data: profileData } = await supabase
              .from("user_profiles")
              .select("avatar")
              .eq("user_id", comment.user_id)
              .single();
            avatarUrl = profileData?.avatar || null;
          }

          // 직급 정보 조회
          let positionName = "직급 미설정";
          console.log(`댓글 ${comment.id} 사용자 직급 조회:`, {
            user_id: comment.user_id,
            userData: userData,
            position_id: userData?.position_id,
            hasPositionId: !!userData?.position_id
          });
          
          if (userData?.position_id) {
            const { data: positionData, error: positionError } = await supabase
              .from("positions")
              .select("name")
              .eq("id", userData.position_id)
              .single();
            
            console.log(`댓글 ${comment.id} 직급 조회 결과:`, {
              positionData,
              positionError,
              positionName: positionData?.name
            });
            
            positionName = positionData?.name || "직급 미설정";
          } else {
            console.log(`댓글 ${comment.id} position_id가 없음:`, userData?.position_id);
          }

          if (userError) {
            logger.warn(
              `사용자 정보 조회 실패 (${comment.user_id}):`,
              userError
            );
          } else {
            logger.log(`댓글 작성자 정보 (${comment.user_id}):`, userData);
            logger.log(`댓글 작성자 아바타:`, avatarUrl);
            logger.log(`댓글 작성자 직급:`, positionName);
          }

          formattedComments.push({
            id: comment.id,
            post_id: comment.post_id,
            user_id: comment.user_id,
            content: comment.content,
            created_at: comment.created_at,
            updated_at: comment.updated_at,
            user_name: userData?.name || "알 수 없음",
            user_avatar: avatarUrl,
            user_position: positionName,
            user_team: userData?.team || "팀 미설정",
          });
        } catch (error) {
          logger.warn(`댓글 ${comment.id} 처리 중 오류:`, error);
          // 오류가 발생해도 기본 정보는 포함
          formattedComments.push({
            id: comment.id,
            post_id: comment.post_id,
            user_id: comment.user_id,
            content: comment.content,
            created_at: comment.created_at,
            updated_at: comment.updated_at,
            user_name: "알 수 없음",
            user_avatar: null,
            user_position: "직급 미설정",
            user_team: "팀 미설정",
          });
        }
      }
    }

    // 7단계: 좋아요 개수 조회
    const { data: likesData, error: likesError } = await supabase
      .from("post_likes")
      .select("id")
      .eq("post_id", postId);

    if (likesError) {
      logger.error("좋아요 조회 오류:", likesError);
    }

    const likeCount = likesData?.length || 0;
    logger.log("좋아요 개수:", likeCount);

    // 8단계: 조회수 증가
    const newViewCount = (postData.view_count || 0) + 1;
    await supabase
      .from("posts")
      .update({ view_count: newViewCount })
      .eq("id", postId);

    // 8단계: 데이터 반환
    logger.log("최종 댓글 데이터:", formattedComments);
    return {
      id: postData.id,
      title: postData.title,
      content: postData.content,
      category: postData.category,
      is_pinned: postData.is_pinned || false,
      created_at: postData.created_at,
      updated_at: postData.updated_at,
      user_id: postData.author_id,
      user_name: userData?.name || "알 수 없음",
      user_avatar: (userData?.user_profiles as any)?.avatar || null,
      user_position: positionName || "직급 미설정",
      user_team: userData?.team || "팀 미설정",
      user_branch: userData?.branch || "지점 미설정",
      attachments: attachmentsData || [],
      comments: formattedComments,
      view_count: newViewCount,
      like_count: likeCount,
      comment_count: formattedComments.length,
    } as Post;
  } catch (error) {
    logger.error("게시글 상세 조회 중 오류:", error);
    return null;
  }
};

// 게시글 수정
export const updatePost = async (
  postId: string,
  postData: CreatePostData,
  newAttachments?: File[],
  userId?: string
): Promise<{ success: boolean; error?: string }> => {
  try {
    // 1단계: 게시글 정보 수정
    const { error } = await supabase
      .from("posts")
      .update({
        title: postData.title,
        content: postData.content,
        category: postData.category,
        is_pinned: postData.is_pinned || false,
        updated_at: new Date().toISOString(),
      })
      .eq("id", postId);

    if (error) {
      logger.error("게시글 수정 오류:", error);
      return { success: false, error: "게시글 수정에 실패했습니다." };
    }

    // 2단계: 새로운 첨부파일 추가 (있는 경우)
    if (newAttachments && newAttachments.length > 0) {
      logger.log("사용자 ID:", userId);
      logger.log("첨부파일 개수:", newAttachments.length);

      // 현재 인증된 사용자 확인
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();
      logger.log("현재 인증된 사용자:", currentUser?.id);

      try {
        const attachmentData: Array<{
          post_id: string;
          file_name: string;
          file_path: string;
          file_size: number;
          mime_type: string;
          uploaded_by?: string;
        }> = [];

        for (const file of newAttachments) {
          logger.log("파일 처리 시작:", file.name, "크기:", file.size);

          // 파일명을 안전하게 처리 (한글 제거, 특수문자 제거)
          const safeFileName = file.name
            .replace(/[^\w\s.-]/g, "") // 특수문자 제거
            .replace(/\s+/g, "_") // 공백을 언더스코어로 변경
            .replace(/[가-힣]/g, "") // 한글 제거
            .toLowerCase();

          const fileName = `${Date.now()}-${safeFileName}`;
          logger.log("안전한 파일명:", fileName);

          const { data: uploadData, error: uploadError } =
            await supabase.storage
              .from("post-attachments")
              .upload(fileName, file);

          if (uploadError) {
            logger.error("파일 업로드 오류:", uploadError);
            continue; // 이 파일은 건너뛰고 다음 파일 처리
          }

          logger.log("파일 업로드 성공:", fileName);

          // 공개 URL 생성
          const {
            data: { publicUrl },
          } = supabase.storage.from("post-attachments").getPublicUrl(fileName);

          logger.log("공개 URL:", publicUrl);

          // uploaded_by 필드를 완전히 제거하고 테스트
          const attachmentRecord = {
            post_id: postId,
            file_name: file.name,
            file_path: publicUrl,
            file_size: file.size,
            mime_type: file.type || getMimeTypeFromFileName(file.name),
          };

          attachmentData.push(attachmentRecord);

          logger.log(
            "첨부파일 데이터 추가됨:",
            attachmentData[attachmentData.length - 1]
          );
        }

        if (attachmentData.length > 0) {
          logger.log("첨부파일 데이터:", attachmentData);
          logger.log("첨부파일 개수:", attachmentData.length);

          // 각 첨부파일 데이터의 uploaded_by 확인
          attachmentData.forEach((data, index) => {
            logger.log(`첨부파일 ${index + 1} uploaded_by:`, data.uploaded_by);
          });

          const { error: attachmentError } = await supabase
            .from("post_attachments")
            .insert(attachmentData);

          if (attachmentError) {
            logger.error("새 첨부파일 추가 오류 상세:", {
              message: attachmentError.message,
              details: attachmentError.details,
              hint: attachmentError.hint,
              code: attachmentError.code,
              fullError: attachmentError,
            });
            logger.warn(
              "새 첨부파일 추가에 실패했지만 게시글은 수정되었습니다."
            );
          } else {
            logger.log("새 첨부파일 추가 성공:", attachmentData.length, "개");
          }
        } else {
          logger.log("첨부파일 데이터가 없습니다.");
        }
      } catch (error) {
        logger.error("첨부파일 처리 중 오류:", error);
        logger.warn("첨부파일 처리에 실패했지만 게시글은 수정되었습니다.");
      }
    }

    return { success: true };
  } catch (error) {
    logger.error("게시글 수정 중 오류:", error);
    return { success: false, error: "게시글 수정 중 오류가 발생했습니다." };
  }
};

// 첨부파일 삭제
export const deleteAttachment = async (
  attachmentId: string
): Promise<{ success: boolean; error?: string }> => {
  try {
    const { error } = await supabase
      .from("post_attachments")
      .delete()
      .eq("id", attachmentId);

    if (error) {
      logger.error("첨부파일 삭제 오류:", error);
      return { success: false, error: "첨부파일 삭제에 실패했습니다." };
    }

    return { success: true };
  } catch (error) {
    logger.error("첨부파일 삭제 중 오류:", error);
    return { success: false, error: "첨부파일 삭제 중 오류가 발생했습니다." };
  }
};

// 게시글 삭제
export const deletePost = async (
  postId: string
): Promise<{ success: boolean; error?: string }> => {
  try {
    // 먼저 첨부파일 삭제
    const { error: attachmentError } = await supabase
      .from("post_attachments")
      .delete()
      .eq("post_id", postId);

    if (attachmentError) {
      logger.error("첨부파일 삭제 오류:", attachmentError);
    }

    // 게시글 삭제
    const { error } = await supabase.from("posts").delete().eq("id", postId);

    if (error) {
      logger.error("게시글 삭제 오류:", error);
      return { success: false, error: "게시글 삭제에 실패했습니다." };
    }

    return { success: true };
  } catch (error) {
    logger.error("게시글 삭제 중 오류:", error);
    return { success: false, error: "게시글 삭제 중 오류가 발생했습니다." };
  }
};

// ===== 댓글 관련 함수들 =====

// 댓글 작성
export const createComment = async (
  postId: string,
  commentData: CreateCommentData
): Promise<{ success: boolean; comment?: any; error?: string }> => {
  try {
    // 1단계: Supabase Auth에서 사용자 정보 조회
    const {
      data: { user },
    } = await supabase.auth.getUser();

    let actualUser = user;

    // 2단계: Supabase Auth에 사용자가 없으면 로컬 스토리지에서 확인
    if (!user) {
      if (typeof window !== "undefined") {
        const sessionData = localStorage.getItem("nms-user-session");
        if (sessionData) {
          try {
            const localUser = JSON.parse(sessionData);

            if (localUser && localUser.id) {
              // 로컬 세션을 사용하여 댓글 작성 시도
              actualUser = localUser;
            }
          } catch (parseError) {
            logger.error("로컬 세션 파싱 오류:", parseError);
          }
        }
      }
    }

    if (!actualUser || !actualUser.id) {
      return { success: false, error: "로그인이 필요합니다." };
    }

    // 사용자 ID가 올바른 형식인지 확인
    if (
      !actualUser.id ||
      typeof actualUser.id !== "string" ||
      actualUser.id.length < 10
    ) {
      logger.error("잘못된 사용자 ID 형식:", actualUser.id);
      return { success: false, error: "사용자 ID 형식이 올바르지 않습니다." };
    }

    // 사용자 정보 조회
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("name, branch, team")
      .eq("id", actualUser.id)
      .single();

    if (userError) {
      logger.error("사용자 정보 조회 오류:", userError);
      return { success: false, error: "사용자 정보를 찾을 수 없습니다." };
    }

    // 사용자 프로필 정보 조회 (아바타)
    const { data: profileData } = await supabase
      .from("user_profiles")
      .select("avatar")
      .eq("user_id", actualUser.id)
      .single();

    // 사용자 직급 정보 조회 (가장 높은 레벨의 직급 선택)
    const { data: userPositions, error: positionError } = await supabase
      .from("user_positions")
      .select("position_id")
      .eq("user_id", actualUser.id)
      .eq("is_active", true);

    let positionName = "직급 미설정";
    if (!positionError && userPositions && userPositions.length > 0) {
      // 각 직급의 레벨을 조회하여 가장 높은 레벨 선택
      const positionIds = userPositions.map((up) => up.position_id);
      const { data: positions, error: positionsError } = await supabase
        .from("positions")
        .select("id, name, level")
        .in("id", positionIds)
        .order("level", { ascending: false })
        .limit(1)
        .single();

      if (!positionsError && positions) {
        positionName = positions.name;
      }
    } else if (positionError) {
      logger.error("직급 정보 조회 오류:", positionError);
      logger.warn("직급 정보 없음, 기본값 사용");
    }

    // 댓글 생성 시작

    // 사용자 ID 유효성 검사
    if (!actualUser || !actualUser.id) {
      return { success: false, error: "사용자 정보를 찾을 수 없습니다." };
    }

    if (typeof actualUser.id !== "string" || actualUser.id.length < 10) {
      return { success: false, error: "사용자 ID가 올바르지 않습니다." };
    }

    // 사용자 ID가 실제로 users 테이블에 존재하는지 확인
    const { data: userCheck, error: userCheckError } = await supabase
      .from("users")
      .select("id")
      .eq("id", actualUser.id)
      .single();

    if (userCheckError || !userCheck) {
      return {
        success: false,
        error: `사용자 ID '${actualUser.id}'가 users 테이블에 존재하지 않습니다.`,
      };
    }

    // post_id가 실제로 posts 테이블에 존재하는지 확인
    const { data: postCheck, error: postCheckError } = await supabase
      .from("posts")
      .select("id")
      .eq("id", postId)
      .single();

    if (postCheckError || !postCheck) {
      return {
        success: false,
        error: `게시글 ID '${postId}'가 posts 테이블에 존재하지 않습니다.`,
      };
    }

    // 댓글 생성 시도

    const { data: comment, error: commentError } = await supabase
      .from("post_comments")
      .insert({
        post_id: postId,
        user_id: actualUser.id,
        content: commentData.content,
      })
      .select()
      .single();

    if (commentError) {
      logger.error("댓글 생성 오류:", commentError);
      logger.error("오류 객체 상세:", {
        error: commentError,
        errorType: typeof commentError,
        errorKeys: Object.keys(commentError),
        errorString: JSON.stringify(commentError),
        errorCode: commentError?.code,
        errorMessage: commentError?.message,
        errorDetails: commentError?.details,
        errorHint: commentError?.hint,
      });

      // 오류 코드가 있는 경우
      if (commentError.code) {
        if (commentError.code === "42501") {
          logger.error("RLS 정책 위반 - 다음을 확인하세요:");
          logger.error(
            "1. post_comments 테이블에 RLS 정책이 올바르게 설정되었는지"
          );
          logger.error("2. auth.uid()가 올바르게 설정되었는지");
          logger.error("3. 사용자 ID가 users 테이블에 존재하는지");
          return {
            success: false,
            error:
              "권한 문제로 댓글 작성에 실패했습니다. 관리자에게 문의하세요.",
          };
        } else if (commentError.code === "23503") {
          logger.error("외래키 제약조건 위반 - 다음을 확인하세요:");
          logger.error("1. 사용자 ID가 users 테이블에 존재하는지");
          logger.error("2. post_id가 posts 테이블에 존재하는지");
          return {
            success: false,
            error:
              "데이터 무결성 문제로 댓글 작성에 실패했습니다. 관리자에게 문의하세요.",
          };
        }
      }

      return { success: false, error: "댓글 작성에 실패했습니다." };
    }

    // 댓글 정보에 사용자 정보 추가
    const commentWithUser = {
      ...comment,
      user_name: userData.name,
      user_position: positionName,
      user_team: userData.team,
      user_avatar: profileData?.avatar || null,
    };

    return { success: true, comment: commentWithUser };
  } catch (error) {
    return { success: false, error: "댓글 작성 중 오류가 발생했습니다." };
  }
};

// 댓글 목록 조회
export const getComments = async (
  postId: string
): Promise<{ success: boolean; comments?: any[]; error?: string }> => {
  try {
    const { data: comments, error } = await supabase
      .from("post_comments")
      .select(
        `
        *,
        users!post_comments_user_id_fkey (
          name,
          branch,
          team
        ),
        positions!user_positions_position_id_fkey (
          name
        )
      `
      )
      .eq("post_id", postId)
      .order("created_at", { ascending: true });

    if (error) {
      return { success: false, error: "댓글 조회에 실패했습니다." };
    }

    // 사용자 ID 목록 추출
    const userIds = [...new Set(comments.map((c) => c.user_id))];

    // 프로필 정보 조회
    const { data: profiles } = await supabase
      .from("user_profiles")
      .select("user_id, avatar")
      .in("user_id", userIds);

    const profileMap = new Map(
      profiles?.map((p) => [p.user_id, p.avatar]) || []
    );

    // 댓글 정보 정리
    const formattedComments = comments.map((comment) => ({
      id: comment.id,
      post_id: comment.post_id,
      user_id: comment.user_id,
      content: comment.content,
      created_at: comment.created_at,
      updated_at: comment.updated_at,
      user_name: comment.users?.name || "알 수 없음",
      user_position: comment.positions?.name || "직급 미설정",
      user_team: comment.users?.team || "팀 미설정",
      user_avatar: profileMap.get(comment.user_id) || null,
    }));

    return { success: true, comments: formattedComments };
  } catch (error) {
    return { success: false, error: "댓글 조회 중 오류가 발생했습니다." };
  }
};

// 댓글 삭제
export const deleteComment = async (
  commentId: string
): Promise<{ success: boolean; error?: string }> => {
  try {
    const { error } = await supabase
      .from("post_comments")
      .delete()
      .eq("id", commentId);

    if (error) {
      return { success: false, error: "댓글 삭제에 실패했습니다." };
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: "댓글 삭제 중 오류가 발생했습니다." };
  }
};

// 댓글 수정
export const updateComment = async (
  commentId: string,
  content: string
): Promise<{ success: boolean; comment?: any; error?: string }> => {
  try {
    const { data: comment, error } = await supabase
      .from("post_comments")
      .update({
        content: content.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", commentId)
      .select()
      .single();

    if (error) {
      logger.error("댓글 수정 오류:", error);
      return { success: false, error: "댓글 수정에 실패했습니다." };
    }

    // 수정된 댓글 정보에 사용자 정보 추가
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("name, branch, team")
      .eq("id", comment.user_id)
      .single();

    if (userError) {
      logger.error("사용자 정보 조회 오류:", userError);
    }

    // 직급 정보 조회
    let positionName = "직급 미설정";
    if (userData) {
      const { data: userPositions, error: positionError } = await supabase
        .from("user_positions")
        .select("position_id")
        .eq("user_id", comment.user_id)
        .eq("is_active", true);

      if (!positionError && userPositions && userPositions.length > 0) {
        // 각 직급의 레벨을 조회하여 가장 높은 레벨 선택
        const positionIds = userPositions.map((up) => up.position_id);
        const { data: positions, error: positionsError } = await supabase
          .from("positions")
          .select("id, name, level")
          .in("id", positionIds)
          .order("level", { ascending: false })
          .limit(1)
          .single();

        if (!positionsError && positions) {
          positionName = positions.name;
        }
      } else if ((userData as any).position) {
        positionName = (userData as any).position;
      }
    }

    const commentWithUser = {
      ...comment,
      user_name: userData?.name || "알 수 없음",
      user_position: positionName,
      user_team: userData?.team || "팀 미설정",
    };

    return { success: true, comment: commentWithUser };
  } catch (error) {
    logger.error("댓글 수정 중 오류:", error);
    return { success: false, error: "댓글 수정 중 오류가 발생했습니다." };
  }
};

// 홈페이지용 게시글 인터페이스
interface HomePagePost {
  id: string;
  title: string;
  content: string;
  category: string;
  created_at: string;
  author: string;
  position: string;
  branch: string;
  team: string;
}

// 최근 게시글 조회 (메인 페이지용)
export const getRecentPosts = async (
  limit: number = 5
): Promise<{ success: boolean; posts?: HomePagePost[]; error?: string }> => {
  try {
    // posts 테이블에서 게시글 조회
    const { data: posts, error } = await supabase
      .from("posts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      logger.error("posts 조회 오류:", error);
      return { success: false, error: `게시글 조회 실패: ${error.message}` };
    }

    if (!posts || posts.length === 0) {
      return { success: true, posts: [] };
    }

    // 각 게시글에 대해 사용자 정보를 별도로 조회
    const postsWithUserInfo = await Promise.all(
      posts.map(async (post) => {
        try {
          // 실제 테이블 구조에 맞는 필드명 사용
          // author_id, user_id, 또는 다른 필드명일 수 있음
          const authorId =
            post.author_id || post.user_id || post.author || post.user;

          if (!authorId) {
            logger.warn("작성자 ID를 찾을 수 없습니다:", post);
            return {
              id: post.id,
              title: post.title,
              content: post.content,
              category: post.category,
              created_at: post.created_at,
              author: "작성자 정보 없음",
              position: "직급 미설정",
              branch: "지점 미설정",
              team: "팀 미설정",
            } as HomePagePost;
          }

          // 사용자 정보 조회 (position_id 포함)
          const { data: userData, error: userError } = await supabase
            .from("users")
            .select("name, branch, team, position_id")
            .eq("id", authorId)
            .single();

          if (userError) {
            logger.warn("사용자 정보 조회 실패:", userError);
          }

          // 사용자 직급 정보 조회
          let positionName = "직급 미설정";
          if (userData?.position_id) {
            const { data: positionData, error: positionError } = await supabase
              .from("positions")
              .select("name")
              .eq("id", userData.position_id)
              .single();

            if (!positionError && positionData) {
              positionName = positionData.name;
            }
          }

          const result = {
            id: post.id,
            title: post.title,
            content: post.content,
            category: post.category,
            created_at: post.created_at,
            author: userData?.name || "알 수 없음",
            position: positionName,
            branch: userData?.branch || "지점 미설정",
            team: userData?.team || "팀 미설정",
          } as HomePagePost;

          return result;
        } catch (error) {
          return {
            id: post.id,
            title: post.title,
            content: post.content,
            category: post.category,
            created_at: post.created_at,
            author: "알 수 없음",
            position: "직급 미설정",
            branch: "지점 미설정",
            team: "팀 미설정",
          } as HomePagePost;
        }
      })
    );

    return { success: true, posts: postsWithUserInfo };
  } catch (error) {
    logger.error("getRecentPosts 전체 오류:", error);
    return {
      success: false,
      error: `최근 게시글 조회 중 오류가 발생했습니다: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
};

// 좋아요 토글
export const toggleLike = async (
  postId: string,
  userId: string
): Promise<{
  success: boolean;
  isLiked: boolean;
  likeCount: number;
  error?: string;
}> => {
  try {
    logger.log("toggleLike 호출:", { postId, userId });

    // 먼저 현재 좋아요 상태 확인
    const { data: existingLike, error: checkError } = await supabase
      .from("post_likes")
      .select("id")
      .eq("post_id", postId)
      .eq("user_id", userId)
      .single();

    if (checkError && checkError.code !== "PGRST116") {
      logger.error("좋아요 상태 확인 오류:", checkError);
      return {
        success: false,
        isLiked: false,
        likeCount: 0,
        error: "좋아요 상태 확인에 실패했습니다.",
      };
    }

    const isCurrentlyLiked = !!existingLike;

    if (isCurrentlyLiked) {
      // 좋아요 취소
      const { error: deleteError } = await supabase
        .from("post_likes")
        .delete()
        .eq("post_id", postId)
        .eq("user_id", userId);

      if (deleteError) {
        logger.error("좋아요 취소 오류:", deleteError);
        return {
          success: false,
          isLiked: true,
          likeCount: 0,
          error: "좋아요 취소에 실패했습니다.",
        };
      }
    } else {
      // 좋아요 추가
      logger.log("좋아요 추가 시도:", { postId, userId });
      const { error: insertError } = await supabase.from("post_likes").insert({
        post_id: postId,
        user_id: userId,
      });

      if (insertError) {
        logger.error("좋아요 추가 오류:", insertError);
        logger.error("좋아요 추가 오류 상세:", {
          message: insertError.message,
          details: insertError.details,
          hint: insertError.hint,
          code: insertError.code,
          fullError: insertError,
        });
        return {
          success: false,
          isLiked: false,
          likeCount: 0,
          error: "좋아요 추가에 실패했습니다.",
        };
      }
    }

    // 새로운 좋아요 개수 조회
    const { data: likesData, error: countError } = await supabase
      .from("post_likes")
      .select("id")
      .eq("post_id", postId);

    if (countError) {
      logger.error("좋아요 개수 조회 오류:", countError);
      return {
        success: false,
        isLiked: !isCurrentlyLiked,
        likeCount: 0,
        error: "좋아요 개수 조회에 실패했습니다.",
      };
    }

    return {
      success: true,
      isLiked: !isCurrentlyLiked,
      likeCount: likesData?.length || 0,
    };
  } catch (error) {
    logger.error("좋아요 토글 중 오류:", error);
    return {
      success: false,
      isLiked: false,
      likeCount: 0,
      error: "좋아요 처리 중 오류가 발생했습니다.",
    };
  }
};

// 좋아요 상태 조회
export const getLikeStatus = async (
  postId: string,
  userId: string
): Promise<{ isLiked: boolean; likeCount: number }> => {
  try {
    logger.log("getLikeStatus 호출:", { postId, userId });

    // 사용자의 좋아요 상태 확인
    const { data: userLike, error: userLikeError } = await supabase
      .from("post_likes")
      .select("id")
      .eq("post_id", postId)
      .eq("user_id", userId)
      .single();

    // 전체 좋아요 개수 조회
    const { data: allLikes, error: allLikesError } = await supabase
      .from("post_likes")
      .select("id")
      .eq("post_id", postId);

    return {
      isLiked: !!userLike && !userLikeError,
      likeCount: allLikes?.length || 0,
    };
  } catch (error) {
    logger.error("좋아요 상태 조회 중 오류:", error);
    return { isLiked: false, likeCount: 0 };
  }
};

// 테스트용 게시글 생성 (디버깅용)
export const createTestPost = async (): Promise<{
  success: boolean;
  error?: string;
}> => {
  try {
    // 먼저 사용자가 있는지 확인
    const { data: users, error: usersError } = await supabase
      .from("users")
      .select("id")
      .limit(1);

    if (usersError || !users || users.length === 0) {
      return { success: false, error: "사용자가 없습니다." };
    }

    const userId = users[0].id;

    // 테스트 게시글 생성
    const { error: insertError } = await supabase.from("posts").insert({
      title: "테스트 게시글",
      content: "이것은 테스트 게시글입니다.",
      author_id: userId,
      category: "공지사항",
      is_pinned: false,
    });

    if (insertError) {
      logger.error("테스트 게시글 생성 오류:", insertError);
      return { success: false, error: "테스트 게시글 생성에 실패했습니다." };
    }

    return { success: true };
  } catch (error) {
    logger.error("테스트 게시글 생성 중 오류:", error);
    return {
      success: false,
      error: "테스트 게시글 생성 중 오류가 발생했습니다.",
    };
  }
};
