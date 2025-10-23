export interface Position {
  id: number;
  name: string;
  level: number;
  description: string;
}

export interface User {
  avatar?: string | null;
  id: string;
  email: string;
  name: string;
  branch: string;
  team: string;
  position?: string | null;
  position_id?: number | null;
  positions?: Position | null;
  hire_date?: string | null;
  bank?: string | null;
  bank_account?: string | null;
  address?: string | null;
  detail_address?: string | null;
  resident_number?: string | null;
  emergency_contact?: string | null;
  is_admin?: boolean;
  is_super_admin?: boolean;
  created_at?: string;
  updated_at?: string;
}
