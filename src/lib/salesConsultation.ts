import { supabase } from './supabase';
import { logger } from './logger';

export interface SalesConsultationRequest {
  id: string;
  title: string;
  content: string;
  status: string;
  category?: string;
  created_at: string;
  author: {
    id: string;
    name: string;
    email: string;
    branch: string;
    team: string;
  };
  assigned_user?: {
    id: string;
    name: string;
    email: string;
    branch: string;
    team: string;
  };
}

// 담당자에게 할당된 상담게시판 요청 조회
export const getSalesConsultationRequests = async (userId: string): Promise<SalesConsultationRequest[]> => {
  try {
    console.log("상담게시판 요청 조회 - 사용자 ID:", userId);
    
    const { data: consultations, error } = await supabase
      .from('sales_consultations')
      .select(`
        id,
        title,
        content,
        status,
        category,
        created_at,
        author:users!sales_consultations_author_id_fkey(
          id, name, email, branch, team
        ),
        assigned_user:users!sales_consultations_assigned_to_fkey(
          id, name, email, branch, team
        )
      `)
      .eq('assigned_to', userId)
      .in('status', ['pending', 'in_progress'])
      .neq('status', 'completed')
      .neq('status', 'closed')
      .order('created_at', { ascending: false })
      .limit(5);

    console.log("상담게시판 쿼리 결과:", { consultations, error });

    if (error) {
      logger.error('상담게시판 요청 조회 오류:', error);
      return [];
    }

    // 데이터 구조 변환
    console.log("원본 consultations 데이터:", consultations);
    
    const formattedConsultations = consultations?.map(consultation => {
      console.log("개별 consultation:", consultation);
      return {
        id: consultation.id,
        title: consultation.title,
        content: consultation.content,
        status: consultation.status,
        category: consultation.category,
        created_at: consultation.created_at,
        author: Array.isArray(consultation.author) ? consultation.author[0] : consultation.author,
        assigned_user: Array.isArray(consultation.assigned_user) ? consultation.assigned_user[0] : consultation.assigned_user
      };
    }) || [];

    console.log("변환된 데이터:", formattedConsultations);
    return formattedConsultations;
  } catch (error) {
    logger.error('상담게시판 요청 조회 중 오류:', error);
    return [];
  }
};