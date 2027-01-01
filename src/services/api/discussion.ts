import { http } from './http';

export const providers = { google: 'Google', discord: 'Discord' };
export type Provider = keyof typeof providers;
export type Listing = { type: 'app' | 'extension'; id: string; name: string };
export const topics = ['General', 'Question', 'Tip', 'Issue'] as const;
export type Topic = typeof topics[number];
export type Post = {
  id: string; alias: string; mine: boolean; body: string; created: string; edited: string | null;
  topic: Topic | 'Reply' | 'deleted'; solution: boolean; solved: boolean;
  helpful: number; liked: boolean; reported: boolean; replies: number;
};
export type DiscussionPage = {
  enabled: boolean; providers: Provider[]; viewer: { provider: Provider; alias: string; banned: boolean } | null;
  canSolve: boolean; total: number; size: number; items: Post[];
};
export type Change =
  | { action: 'create' | 'edit'; body: string; token: string; topic: Topic; commentId?: string; parent?: string }
  | { action: 'delete' | 'helpful' | 'solution' | 'report'; commentId: string; value?: boolean };
export const queues = ['pending', 'published', 'reported', 'rejected', 'all'] as const;
export type Queue = typeof queues[number];
export type ModerationPage = {
  counts: Record<Queue, number>;
  items: { id: string; body: string; created: string; alias: string; topic: string; reports: number;
    banned: boolean; status: 'published' | 'pending' | 'rejected' | 'deleted'; edited: string | null;
    parentBody?: string; parentHidden?: boolean; app?: string; extension?: string }[];
  providers: Provider[]; more: boolean; canBan: boolean;
};
const base = '/discussion';
const path = ({ type, id }: Listing) => base + '/' + type + '/' + encodeURIComponent(id);
const options = { preserveKeys: true };
export const discussionApi = {
  page: (target: Listing, params: Record<string, string>) =>
    http.get<DiscussionPage>(path(target) + '?' + new URLSearchParams(params), options),
  login: (provider: Provider, { type, id }: Listing) => http.post<{ url: string }>(base + '/login/' + provider, { type, id }),
  logout: () => http.post(base + '/logout', {}),
  change: (target: Listing, change: Change) => http.post(path(target), change),
  queue: (group: Queue, offset: number, filters: Record<string, string>) =>
    http.get<ModerationPage>('/admin/comments?' + new URLSearchParams({ ...filters, group, offset: String(offset) }), options),
  moderate: ({ id, status, edited }: ModerationPage['items'][number], action: string) =>
    http.post('/admin/comments/' + encodeURIComponent(id), { action, status, edited }),
};
