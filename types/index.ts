export type UserRole =
  | 'god'
  | 'management'
  | 'developer'
  | 'staff'
  | 'trial_staff'
  | 'normal_user';

export type UserStatus = 'active' | 'banned' | 'timeout';
export type ChatType = 'dm' | 'group';
export type GroupRole = 'owner' | 'admin' | 'member';
export type TaskStatus = 'pending' | 'in_progress' | 'in_review' | 'completed';
export type Theme = 'light' | 'dark' | 'system';

export const ROLE_WEIGHTS: Record<UserRole, number> = {
  god: 200,
  management: 100,
  developer: 80,
  staff: 50,
  trial_staff: 20,
  normal_user: 10,
};

export const ROLE_LABELS: Record<UserRole, string> = {
  god: 'God',
  management: 'Management',
  developer: 'Developer',
  staff: 'Staff',
  trial_staff: 'Trial Staff',
  normal_user: 'Member',
};

export const WORKSPACE_ROLES: UserRole[] = [
  'god',
  'management',
  'developer',
  'staff',
  'trial_staff',
];

export const ADMIN_MIN_WEIGHT = 80; // developer+

export interface User {
  id: string;
  email: string;
  display_name: string;
  pfp_url: string;
  public_key: string | null;
  role: UserRole;
  role_weight: number;
  status: UserStatus;
  timeout_until: string | null;
  last_seen: string | null;
  created_at: string;
}

export interface UserKeyBackup {
  user_id: string;
  encrypted_private_key: string;
  key_salt: string;
  updated_at: string;
}

export interface Chat {
  id: string;
  type: ChatType;
  name: string | null;
  description: string | null;
  pfp_url: string | null;
  last_message: string | null;
  last_message_time: string | null;
  pinned_message_id: string | null;
  slowmode_seconds: number;
  key_version: number;
  created_at: string;
}

export interface ChatParticipant {
  chat_id: string;
  user_id: string;
  group_role: GroupRole;
  is_pinned: boolean;
  nickname: string | null;
  encrypted_chat_key: string | null;
  key_version: number;
  joined_at: string;
  user?: User;
}

export interface ChatKeyBackup {
  chat_id: string;
  user_id: string;
  key_version: number;
  encrypted_chat_key: string;
  created_at: string;
}

export interface ChatListItem extends Chat {
  participants: ChatParticipant[];
  dm_user?: User;
  is_pinned?: boolean;
}

export interface MentionedUser {
  id: string;
  display_name: string;
}

export interface Message {
  id: string;
  chat_id: string;
  sender_id: string;
  text: string;
  media_url: string | null;
  is_disappearing: boolean;
  expires_at: string | null;
  is_deleted: boolean;
  edited_at: string | null;
  reply_to_id: string | null;
  mentions: MentionedUser[];
  is_system: boolean;
  created_at: string;
  sender?: User;
  // Client-only optimistic flags
  is_pending?: boolean;
  is_failed?: boolean;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  assigned_by: string;
  assigned_to_user_id: string | null;
  target_role_weight: number;
  status: TaskStatus;
  created_at: string;
  updated_at: string;
  assigner?: User;
  assignee?: User;
}

export interface TaskComment {
  id: string;
  task_id: string;
  user_id: string;
  text: string;
  created_at: string;
  user?: User;
}

export interface WhitelistEntry {
  id: string;
  email: string;
  added_by: string | null;
  created_at: string;
}

export interface FeedbackEntry {
  id: string;
  user_id: string;
  message: string;
  created_at: string;
  user?: User;
}
