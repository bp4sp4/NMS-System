export interface SalesConsultation {
  id: string;
  title: string;
  content: string;
  status: 'pending' | 'in_progress' | 'completed' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  category?: string;
  tags?: string[];
  is_public: boolean;
  created_at: string;
  updated_at: string;
  closed_at?: string;
  author_id: string;
  assigned_to?: string;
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
  replies?: SalesConsultationReply[];
  files?: SalesConsultationFile[];
}

export interface SalesConsultationReply {
  id: string;
  consultation_id: string;
  author_id: string;
  content: string;
  is_internal: boolean;
  created_at: string;
  updated_at: string;
  author: {
    id: string;
    name: string;
    email: string;
    branch?: string;
    team?: string;
  };
}

export interface SalesConsultationFile {
  id: string;
  consultation_id: string;
  reply_id?: string;
  file_name: string;
  file_path: string;
  file_size: number;
  file_type: string;
  file_category: 'recording' | 'kakao_image' | 'other';
  uploaded_by: string;
  created_at: string;
  uploaded_by_user: {
    id: string;
    name: string;
    email: string;
  };
}

export interface CreateConsultationData {
  title: string;
  content: string;
  assigned_to?: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  category?: string;
  tags?: string[];
  is_public?: boolean;
}

export interface UpdateConsultationData {
  title?: string;
  content?: string;
  assigned_to?: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  category?: string;
  tags?: string[];
  status?: 'pending' | 'in_progress' | 'completed' | 'closed';
  is_public?: boolean;
}

export interface CreateReplyData {
  content: string;
  is_internal?: boolean;
}

export interface ConsultationFilters {
  status?: string;
  assigned_to?: string;
  category?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface ConsultationPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
