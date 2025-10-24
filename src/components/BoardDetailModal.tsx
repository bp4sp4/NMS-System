"use client";

import { useState, useEffect } from "react";
import { X, User, Calendar, Tag, Heart, MessageCircle, Edit, Trash2, Send, MoreVertical } from "lucide-react";
import { getPostById, createComment, getComments, toggleLike, deletePost, updateComment, deleteComment } from "@/lib/board";
import { useAuth } from "@/components/AuthContext";
import { supabase } from "@/lib/supabase";
import styles from "./BoardDetailModal.module.css";

interface Post {
  id: string;
  title: string;
  content: string;
  category: string;
  created_at: string;
  author: string;
  position: string;
  branch: string;
  team: string;
  user_id?: string;
  like_count?: number;
  comment_count?: number;
}

interface Comment {
  id: string;
  content: string;
  created_at: string;
  user_name: string;
  user_position: string;
  user_avatar?: string;
  user_id?: string;
}

interface BoardDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  postId: string | null;
}

export default function BoardDetailModal({ isOpen, onClose, postId }: BoardDetailModalProps) {
  const { user } = useAuth();
  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState("");
  const [isLiked, setIsLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [commentLoading, setCommentLoading] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentContent, setEditingCommentContent] = useState("");

  useEffect(() => {
    if (isOpen && postId) {
      fetchPost();
      fetchComments();
      fetchLikeStatus();
    }
  }, [isOpen, postId]);

  // 좋아요 개수 실시간 업데이트
  useEffect(() => {
    if (post?.like_count !== undefined) {
      setLikeCount(post.like_count);
    }
  }, [post?.like_count]);

  const fetchPost = async () => {
    if (!postId) return;
    
    setLoading(true);
    setError(null);
    
    try {
      const result = await getPostById(postId);
      if (result) {
        // getPostById는 Post 객체를 직접 반환하므로 변환 필요
        const postData: Post = {
          id: result.id,
          title: result.title,
          content: result.content,
          category: result.category,
          created_at: result.created_at,
          author: result.user_name,
          position: result.user_position,
          branch: (result as any).user_branch || "",
          team: result.user_team,
          user_id: result.user_id,
          like_count: result.like_count || 0,
          comment_count: result.comment_count || 0,
        };
        console.log("게시글 데이터 로드:", {
          id: postData.id,
          title: postData.title,
          like_count: postData.like_count,
          comment_count: postData.comment_count
        });
        setPost(postData);
        setLikeCount(postData.like_count || 0);
      } else {
        setError("게시글을 불러올 수 없습니다.");
      }
    } catch (err) {
      setError("게시글을 불러오는 중 오류가 발생했습니다.");
      console.error("게시글 조회 오류:", err);
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  };

  // 댓글 조회
  const fetchComments = async () => {
    if (!postId) return;
    
    setCommentsLoading(true);
    console.log("댓글 조회 시도:", postId);
    try {
      // 직접 Supabase에서 댓글 조회
      const { data: commentsData, error } = await supabase
        .from("post_comments")
        .select("*")
        .eq("post_id", postId)
        .order("created_at", { ascending: true });

      if (error) {
        console.error("댓글 조회 오류:", error);
        setComments([]);
        return;
      }

      console.log("댓글 데이터:", commentsData);

      if (commentsData && commentsData.length > 0) {
        // 각 댓글의 사용자 정보를 개별 조회
        const commentsWithUserInfo = await Promise.all(
          commentsData.map(async (comment) => {
            try {
              // 사용자 기본 정보 조회
              const { data: userData, error: userError } = await supabase
                .from("users")
                .select("name, branch, team, position_id")
                .eq("id", comment.user_id)
                .single();

              // 사용자 프로필 정보 별도 조회
              let avatarUrl: string | undefined = undefined;
              if (!userError && userData) {
                const { data: profileData } = await supabase
                  .from("user_profiles")
                  .select("avatar")
                  .eq("user_id", comment.user_id)
                  .single();
                avatarUrl = profileData?.avatar || undefined;
              }

              console.log(`댓글 ${comment.id} 사용자 조회:`, {
                user_id: comment.user_id,
                userData,
                userError
              });

              if (userError || !userData) {
                console.error(`댓글 ${comment.id} 사용자 정보 조회 실패:`, userError);
                return {
                  id: comment.id,
                  content: comment.content,
                  created_at: comment.created_at,
                  user_name: "알 수 없음",
                  user_position: "직급 미설정",
                  user_avatar: undefined,
                  user_id: comment.user_id,
                };
              }

              // 직급 정보 조회
              let positionName = "직급 미설정";
              if (userData?.position_id) {
                const { data: positionData } = await supabase
                  .from("positions")
                  .select("name")
                  .eq("id", userData.position_id)
                  .single();
                positionName = positionData?.name || "직급 미설정";
              }

              console.log(`댓글 ${comment.id} 사용자 아바타:`, {
                user_id: comment.user_id,
                user_name: userData?.name,
                user_avatar: avatarUrl
              });

              return {
                id: comment.id,
                content: comment.content,
                created_at: comment.created_at,
                user_name: userData?.name || "알 수 없음",
                user_position: positionName,
                user_avatar: avatarUrl,
                user_id: comment.user_id,
              };
            } catch (err) {
              console.error("사용자 정보 조회 오류:", err);
              return {
                id: comment.id,
                content: comment.content,
                created_at: comment.created_at,
                user_name: "알 수 없음",
                user_position: "직급 미설정",
                user_avatar: undefined,
                user_id: comment.user_id,
              };
            }
          })
        );

        console.log("댓글 목록 설정:", commentsWithUserInfo);
        setComments(commentsWithUserInfo);
      } else {
        console.log("댓글이 없습니다.");
        setComments([]);
      }
    } catch (err) {
      console.error("댓글 조회 오류:", err);
      setComments([]);
    } finally {
      setCommentsLoading(false);
    }
  };

  // 좋아요 상태 조회
  const fetchLikeStatus = async () => {
    if (!postId || !user?.id) {
      console.log("좋아요 상태 조회 조건 불만족:", { postId, userId: user?.id });
      return;
    }
    
    console.log("좋아요 상태 조회 시도:", { postId, userId: user.id });
    
    try {
      const { data: likeData, error } = await supabase
        .from("post_likes")
        .select("id")
        .eq("post_id", postId)
        .eq("user_id", user.id);
      
      console.log("좋아요 상태 조회 결과:", { likeData, error, isLiked: likeData && likeData.length > 0 });
      setIsLiked(!!(likeData && likeData.length > 0));
    } catch (err) {
      console.error("좋아요 상태 조회 오류:", err);
      setIsLiked(false);
    }
  };

  // 댓글 작성
  const handleCommentSubmit = async () => {
    console.log("댓글 작성 시도:", { postId, newComment: newComment.trim(), userId: user?.id });
    
    if (!postId || !newComment.trim() || !user?.id) {
      console.log("댓글 작성 조건 불만족:", { postId: !!postId, comment: !!newComment.trim(), user: !!user?.id });
      return;
    }
    
    setCommentLoading(true);
    try {
      const result = await createComment(postId, { content: newComment.trim() });
      console.log("댓글 작성 결과:", result);
      
      if (result.success) {
        setNewComment("");
        fetchComments(); // 댓글 목록 새로고침
      } else {
        console.error("댓글 작성 실패:", result.error);
      }
    } catch (err) {
      console.error("댓글 작성 오류:", err);
    } finally {
      setCommentLoading(false);
    }
  };

  // 좋아요 토글
  const handleLikeToggle = async () => {
    if (!postId || !user?.id) return;
    
    try {
      const result = await toggleLike(postId, user.id);
      if (result.success) {
        setIsLiked(result.isLiked);
        setLikeCount(result.likeCount);
      }
    } catch (err) {
      console.error("좋아요 토글 오류:", err);
    }
  };

  // 게시글 삭제
  const handleDeletePost = async () => {
    if (!postId || !user?.id) return;
    
    try {
      const result = await deletePost(postId);
      if (result.success) {
        onClose();
        // 페이지 새로고침 또는 목록 업데이트
        window.location.reload();
      }
    } catch (err) {
      console.error("게시글 삭제 오류:", err);
    }
  };

  // 수정 페이지로 이동
  const handleEditPost = () => {
    if (!postId) return;
    window.location.href = `/board/${postId}/edit`;
  };

  // 댓글 수정 시작
  const handleEditComment = (comment: Comment) => {
    setEditingCommentId(comment.id);
    setEditingCommentContent(comment.content);
  };

  // 댓글 수정 취소
  const handleCancelEditComment = () => {
    setEditingCommentId(null);
    setEditingCommentContent("");
  };

  // 댓글 수정 저장
  const handleSaveEditComment = async () => {
    if (!editingCommentId || !editingCommentContent.trim()) return;
    
    try {
      const result = await updateComment(editingCommentId, editingCommentContent.trim());
      if (result.success) {
        setEditingCommentId(null);
        setEditingCommentContent("");
        fetchComments(); // 댓글 목록 새로고침
      }
    } catch (err) {
      console.error("댓글 수정 오류:", err);
    }
  };

  // 댓글 삭제
  const handleDeleteComment = async (commentId: string) => {
    if (!confirm("댓글을 삭제하시겠습니까?")) return;
    
    try {
      const result = await deleteComment(commentId);
      if (result.success) {
        fetchComments(); // 댓글 목록 새로고침
      }
    } catch (err) {
      console.error("댓글 삭제 오류:", err);
    }
  };

  // 외부 클릭으로 모달 닫기
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const modalOverlay = document.querySelector('[data-modal-overlay]');
      if (modalOverlay && event.target === modalOverlay) {
        console.log("외부 클릭으로 모달 닫기");
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className={styles.modalOverlay} data-modal-overlay>
      <div className={styles.modalContent}>
        <div className={styles.modalHeader}>
          <h2 className={styles.modalTitle}>
            {post ? (post.category === "회사 알림" ? "회사 알림" : post.title) : "게시글"}
          </h2>
          <button 
            className={styles.closeButton}
            onClick={onClose}
            aria-label="닫기"
          >
            <X size={20} />
          </button>
        </div>
        
        <div className={styles.modalBody}>
          {loading ? (
            <div className={styles.loadingSpinner}>
              <div className={styles.spinner}></div>
            </div>
          ) : error ? (
            <div className={styles.errorMessage}>
              <p>{error}</p>
            </div>
          ) : post ? (
            <>
              <div className={styles.postMeta}>
                <div className={styles.metaItem}>
                  
                  <span className={styles.metaLabel}>작성자 :</span>
                  <div className={styles.authorInfo}>
                    <span>{post.author}</span>
                    <span className={styles.authorPosition}>{post.position}</span>
                  </div>
                </div>
                <div className={styles.metaItem}>
                  
                  <span className={styles.metaLabel}>작성일 :</span>
                  <span>{formatDate(post.created_at)}</span>
                </div>
              </div>
              
              <div className={styles.postContent}>
                {post.category === "회사 알림" ? (
                  <div dangerouslySetInnerHTML={{ __html: post.content }} />
                ) : (
                  post.content
                )}
              </div>

              {/* 좋아요 및 댓글 버튼 */}
              <div className={styles.actionButtons}>
                <button 
                  className={`${styles.actionButton} ${isLiked ? styles.liked : ''}`}
                  onClick={handleLikeToggle}
                  style={{ 
                    backgroundColor: isLiked ? '#ef4444' : '#f1f5f9',
                    color: isLiked ? 'white' : '#64748b'
                  }}
                >
                  <Heart size={16} fill={isLiked ? 'white' : 'none'} />
                  <span>{likeCount || 0}</span>
                </button>
                <button className={`${styles.actionButton} ${styles.commentButton}`}>
                  <MessageCircle size={16} />
                  <span>{comments.length}</span>
                </button>
              </div>

              {/* 수정/삭제 버튼 (작성자 또는 관리자) */}
              {(() => {
                const isAuthor = user?.id === post.user_id;
                const isAdmin = user?.branch === "경영지원본부" || user?.branch === "대표이사";
                const canEdit = isAuthor || isAdmin;
                
                console.log("권한 체크:", { 
                  userId: user?.id, 
                  postUserId: post.user_id, 
                  isAuthor,
                  isAdmin,
                  canEdit,
                  userBranch: user?.branch
                });
                return canEdit;
              })() && (
                <div className={styles.editButtons}>
                  <button 
                    className={styles.editButton}
                    onClick={handleEditPost}
                  >
                    <Edit size={16} />
                    수정
                  </button>
                  <button 
                    className={styles.deleteButton}
                    onClick={() => setShowDeleteConfirm(true)}
                  >
                    <Trash2 size={16} />
                    삭제
                  </button>
                </div>
              )}

              {/* 댓글 섹션 */}
              <div className={styles.commentsSection}>
                <h4 className={styles.commentsTitle}>댓글 {comments.length}개</h4>
                
                {/* 댓글 목록 */}
                <div className={styles.commentsList}>
                  {commentsLoading ? (
                    <div className={styles.loadingSpinner}>
                      <div className={styles.spinner}></div>
                      <p>댓글을 불러오는 중...</p>
                    </div>
                  ) : comments.length > 0 ? (
                    comments.map((comment) => (
                      <div key={comment.id} className={styles.commentItem}>
                        <div className={styles.commentMainContent}>
                          {/* 아바타 */}
                          <div className={styles.commentAvatar}>
                            {comment.user_avatar ? (
                              <img
                                src={comment.user_avatar}
                                alt={comment.user_name}
                                className="w-full h-full rounded-full object-cover"
                              />
                            ) : (
                              comment.user_name?.charAt(0) || "U"
                            )}
                          </div>

                          {/* 작성자+내용+시간을 오른쪽에 한 묶음으로 */}
                          <div className={styles.commentRightContent}>
                            <div className={styles.commentContentWrapper}>
                              <div className={styles.commentAuthor}>
                                <span className={styles.commentAuthorName}>{comment.user_name}</span>
                                <span className={styles.commentAuthorTag}>{comment.user_position}</span>
                              </div>
                              <div className={styles.commentContent}>
                                {editingCommentId === comment.id ? (
                                  <textarea
                                    className={styles.commentEditInput}
                                    value={editingCommentContent}
                                    onChange={(e) => setEditingCommentContent(e.target.value)}
                                    rows={3}
                                  />
                                ) : (
                                  comment.content
                                )}
                              </div>
                            </div>
                            <div className={styles.commentMeta}>
                              <span>{formatDate(comment.created_at)}</span>
                              {/* 댓글 작성자만 수정/삭제 버튼 표시 */}
                              {user?.id === comment.user_id && (
                                <div className={styles.commentActions}>
                                  {editingCommentId === comment.id ? (
                                    <>
                                      <button 
                                        className={styles.commentActionButton}
                                        onClick={handleSaveEditComment}
                                      >
                                        저장
                                      </button>
                                      <button 
                                        className={styles.commentActionButton}
                                        onClick={handleCancelEditComment}
                                      >
                                        취소
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button 
                                        className={styles.commentActionButton}
                                        onClick={() => handleEditComment(comment)}
                                      >
                                        <Edit size={14} />
                                      </button>
                                      <button 
                                        className={styles.commentActionButton}
                                        onClick={() => handleDeleteComment(comment.id)}
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className={styles.noComments}>
                      <p>아직 댓글이 없습니다. 첫 번째 댓글을 작성해보세요!</p>
                    </div>
                  )}
                </div>

                {/* 댓글 작성 */}
                {user && (
                  <div className={styles.commentInputSection}>
                    <div className={styles.commentInputHeader}>
                      <div className={styles.commentInputAvatar}>
                        {user.avatar ? (
                          <img
                            src={user.avatar}
                            alt={user.name}
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          user.name?.charAt(0) || "U"
                        )}
                      </div>
                      <div className={styles.commentInputName}>
                        {user.name}
                      </div>
                      <textarea
                        value={newComment}
                        onChange={(e) => setNewComment(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                            e.preventDefault();
                            handleCommentSubmit();
                          }
                        }}
                        placeholder="댓글을 남겨보세요"
                        className={styles.commentInputField}
                        rows={3}
                      />
                    </div>
                    <div className={styles.commentInputFooter}>
                      <div className={styles.commentInputIcons}>
                        {/* 아이콘들 */}
                      </div>
                      <button 
                        className={`${styles.commentSubmitButton} ${newComment.trim() ? styles.active : ''}`}
                        onClick={handleCommentSubmit}
                        disabled={!newComment.trim() || commentLoading}
                      >
                        {commentLoading ? '작성 중...' : '등록'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* 삭제 확인 모달 */}
      {showDeleteConfirm && (
        <div className={styles.deleteConfirmOverlay}>
          <div className={styles.deleteConfirmModal}>
            <h3>게시글 삭제</h3>
            <p>정말로 이 게시글을 삭제하시겠습니까?</p>
            <div className={styles.deleteConfirmButtons}>
              <button 
                className={styles.cancelButton}
                onClick={() => setShowDeleteConfirm(false)}
              >
                취소
              </button>
              <button 
                className={styles.confirmDeleteButton}
                onClick={handleDeletePost}
              >
                삭제
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
