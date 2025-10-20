import { supabase } from './supabase';
import { logger } from './logger';

export interface ContractTemplate {
  id: string;
  name: string;
  description?: string;
  file_data: string; // base64 encoded file data
  file_type: string;
  file_name: string;
  created_at: string;
}

// 템플릿 목록 조회
export async function getContractTemplates(): Promise<ContractTemplate[]> {
  try {
    
    const { data, error } = await supabase
      .from('contract_templates')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('템플릿 조회 오류:', error);
      throw error;
    }

    return data || [];
  } catch (error) {
    logger.error('템플릿 조회 오류:', error);
    throw error;
  }
}

// 템플릿 저장
export async function saveContractTemplate(
  name: string,
  fileData: string,
  fileType: string,
  fileName: string,
  description?: string
): Promise<ContractTemplate> {
  try {
    
    const { data, error } = await supabase
      .from('contract_templates')
      .insert({
        name,
        description: description || '',
        file_data: fileData,
        file_type: fileType,
        file_name: fileName,
        created_at: new Date().toISOString()
      })
      .select()
      .single();

    if (error) {
      logger.error('템플릿 저장 오류:', error);
      throw error;
    }

    return data;
  } catch (error) {
    logger.error('템플릿 저장 오류:', error);
    throw error;
  }
}

// 템플릿 조회
export async function getContractTemplate(id: string): Promise<ContractTemplate> {
  try {
    
    const { data, error } = await supabase
      .from('contract_templates')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      logger.error('템플릿 조회 오류:', error);
      throw error;
    }

    return data;
  } catch (error) {
    logger.error('템플릿 조회 오류:', error);
    throw error;
  }
}

// 템플릿 삭제
export async function deleteContractTemplate(id: string): Promise<void> {
  try {
    
    const { error } = await supabase
      .from('contract_templates')
      .delete()
      .eq('id', id);

    if (error) {
      logger.error('템플릿 삭제 오류:', error);
      throw error;
    }
  } catch (error) {
    logger.error('템플릿 삭제 오류:', error);
    throw error;
  }
}
