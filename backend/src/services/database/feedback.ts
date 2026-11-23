import { allFeedbackRatingCategories, type EventFeedbackRecord, type FeedbackFilters } from '../../types/event-feedback.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class FeedbackService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;

  constructor(connection: FeedbackService['connection']) {
    this.connection = connection;
  }

  async recordEventFeedback(input: Pick<EventFeedbackRecord, 'edition_slug' | 'submission_id' | 'payload_hash' | 'category' | 'rating' | 'category_ratings' | 'message' | 'name' | 'email' | 'user_id'>) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      // A unique key makes concurrent retries atomic without overwriting reviews.
      const { data, error } = await this.connection.client.from('event_feedback').insert(input).select('id').single();
      if (!error) return { created: true, conflict: false };
      if (error.code !== '23505') throw new Error('Could not save feedback. Please try again.');
      const { data: existing, error: readError } = await this.connection.client.from('event_feedback').select('payload_hash').eq('edition_slug', input.edition_slug).eq('submission_id', input.submission_id).single();
      if (readError || !existing) throw new Error('Could not verify feedback submission. Please try again.');
      return { created: false, conflict: existing.payload_hash !== input.payload_hash };
    }
    const existing = mockStorage.eventFeedback.find(row => row.edition_slug === input.edition_slug && row.submission_id === input.submission_id);
    if (existing) return { created: false, conflict: existing.payload_hash !== input.payload_hash };
    const now = new Date().toISOString();
    mockStorage.eventFeedback.push({ ...input, id: crypto.randomUUID(), status: 'new', internal_notes: '', created_at: now, updated_at: now });
    return { created: true, conflict: false };
  }

  async listEventFeedback(edition: string, filters: FeedbackFilters) {
    this.connection.assertCanExecute();
    const offset = (filters.page - 1) * 50;
    if (this.connection.isLive && this.connection.client) {
      let query = this.connection.client.from('event_feedback').select('id,edition_slug,category,rating,category_ratings,message,name,email,user_id,status,internal_notes,created_at,updated_at', { count: 'exact' }).eq('edition_slug', edition);
      if (filters.before) query = query.lte('created_at', filters.before);
      if (filters.category === 'all_categories') query = query.eq('category', 'all_categories');
      else if (filters.category) query = query.not(`category_ratings->>${filters.category}`, 'is', null);
      if (filters.status) query = query.eq('status', filters.status);
      if (filters.rating) query = query.eq('rating', filters.rating);
      const { data, count, error } = await query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + 49);
      if (error) throw new Error('Could not load feedback.');
      return { entries: data || [], total: count || 0 };
    }
    const rows = mockStorage.eventFeedback.filter(row => row.edition_slug === edition && (!filters.before || row.created_at <= filters.before) && (!filters.category || (filters.category === 'all_categories' ? row.category === 'all_categories' : row.category_ratings?.[filters.category as keyof typeof row.category_ratings] != null || row.category === filters.category)) && (!filters.status || row.status === filters.status) && (!filters.rating || row.rating === filters.rating)).sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
    return { entries: rows.slice(offset, offset + 50).map(({ submission_id, payload_hash, ...row }) => row), total: rows.length };
  }

  async getEventFeedbackStats(edition: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.rpc('event_feedback_stats', { p_edition_slug: edition });
      if (error) throw new Error('Could not load feedback summary.');
      return data;
    }
    const rows = mockStorage.eventFeedback.filter(row => row.edition_slug === edition);
    const scores = rows.flatMap(row => allFeedbackRatingCategories.flatMap(category => {
      const value = row.category_ratings?.[category] ?? (row.category === category ? row.rating : undefined);
      return value == null ? [] : [{ category, rating: value }];
    }));
    return {
      total: rows.length,
      totalRatings: scores.length,
      average: scores.length ? scores.reduce((sum, score) => sum + score.rating, 0) / scores.length : null,
      ratings: Object.fromEntries([1, 2, 3, 4, 5].map(rating => [rating, scores.filter(score => score.rating === rating).length])),
      categoryAverages: Object.fromEntries(allFeedbackRatingCategories.map(category => {
        const categoryScores = scores.filter(score => score.category === category);
        return [category, { count: categoryScores.length, average: categoryScores.length ? categoryScores.reduce((sum, score) => sum + score.rating, 0) / categoryScores.length : null }];
      })),
    };
  }

  async reviewEventFeedback(edition: string, id: string, input: { status: EventFeedbackRecord['status']; internalNotes: string }) {
    this.connection.assertCanExecute();
    const update = { status: input.status, internal_notes: input.internalNotes, updated_at: new Date().toISOString() };
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('event_feedback').update(update).eq('id', id).eq('edition_slug', edition).select('id,status,internal_notes,updated_at').maybeSingle();
      if (error) throw new Error('Could not update feedback.');
      return data;
    }
    const row = mockStorage.eventFeedback.find(row => row.id === id && row.edition_slug === edition);
    if (!row) return null;
    Object.assign(row, update);
    return { id: row.id, ...update };
  }

  async getFeedbackTeam(token: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) { const { data, error } = await this.connection.client.from('teams').select('id, edition_slug, team_name, problem_statement_title, solution_medium').eq('feedback_token', token).maybeSingle(); if (error) throw new Error(error.message); return data; }
    return mockStorage.teams.find((item: any) => item.feedback_token === token) || null;
  }

  async recordProjectFeedback(params: { teamId: string; editionSlug: string; name?: string; email?: string; rating: number; feedback: string }) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) { const { data, error } = await this.connection.client.from('project_feedback').insert({ team_id: params.teamId, edition_slug: params.editionSlug, visitor_name: params.name || null, visitor_email: params.email || null, rating: params.rating, feedback: params.feedback }).select().single(); if (error) throw new Error(error.message); return data; }
    const entry = { id: `feedback_${Date.now()}`, team_id: params.teamId, edition_slug: params.editionSlug, visitor_name: params.name || null, visitor_email: params.email || null, rating: params.rating, feedback: params.feedback, created_at: new Date().toISOString() }; (mockStorage as any).projectFeedback ||= []; (mockStorage as any).projectFeedback.push(entry); return entry;
  }
}
