import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

const eligible = ['confirmed', 'checked_in'];
const teamFields = ['id', 'team_name', 'problem_statement_title', 'solution_medium', 'domain_tags', 'hardware_details'] as const;
const submissionFields = ['title', 'summary', 'github_url', 'demo_video_url', 'live_demo_url', 'source_archive_url', 'evidence_url', 'results_summary', 'pitch_deck_url', 'tech_stack', 'hardware_bom', 'submitted_at', 'updated_at'] as const;
const docFields = ['documentation_url', 'submitted_at', 'updated_at'] as const;
const pick = <K extends string>(row: Record<string, any>, keys: readonly K[]): Record<K, any> =>
  Object.fromEntries(keys.map(key => [key, row[key] ?? null])) as Record<K, any>;

const mockNotes = new Map<string, { summary: string; revision: number; problemStatement: string; updatedAt: string }>();
const keyFor = (edition: string, team: string, actor: string) => JSON.stringify([edition, team, actor]);
const mockEligible = (edition: string) => mockStorage.teams.filter(row =>
  row.edition_slug === edition && eligible.includes(String(row.status)));

export class ReviewerProjectsService {
  private readonly connection: DatabaseConnection;
  constructor(connection: DatabaseConnection) { this.connection = connection; }

  async list(edition: string, start: number, limit: number, search: string) {
    this.connection.assertCanExecute();
    const client = this.connection.client;
    if (this.connection.isLive && client) {
      let query = client.from('teams').select(teamFields.slice(0, 4).join(','), { count: 'exact' })
        .eq('edition_slug', edition).in('status', eligible);
      if (search) query = query.ilike('team_name', '%' + search.replace(/[\\%_]/g, '\\$&') + '%');
      const result = await query.order('team_name').order('id').range(start, start + limit - 1);
      if (result.error) throw result.error;
      return { projects: result.data, total: result.count ?? 0 };
    }
    const rows = mockEligible(edition).filter(row => String(row.team_name).toLowerCase().includes(search.toLowerCase())).sort((a,b) => String(a.team_name).localeCompare(String(b.team_name)) || String(a.id).localeCompare(String(b.id)));
    return { projects: rows.slice(start, start + limit).map(row => pick(row, teamFields.slice(0, 4))), total: rows.length };
  }

  async detail(edition: string, team: string, actor: string) {
    this.connection.assertCanExecute();
    const client = this.connection.client;
    if (this.connection.isLive && client) {
      const project = await client.from('teams').select(teamFields.join(',')).eq('edition_slug', edition)
        .in('status', eligible).eq('id', team).maybeSingle();
      if (project.error) throw project.error;
      if (!project.data) return null;
      const [submission, documentation, note] = await Promise.all([
        client.from('submissions').select(submissionFields.join(',')).eq('edition_slug', edition)
          .eq('team_id', team).in('status', ['submitted', 'evaluated']).maybeSingle(),
        client.from('project_documentation_submissions').select(docFields.join(',')).eq('edition_slug', edition)
          .eq('team_id', team).in('status', ['submitted', 'reviewed']).maybeSingle(),
        client.from('reviewer_research_summaries').select('summary, revision, problemStatement:problem_statement, updatedAt:updated_at')
          .eq('reviewer_id', actor).eq('team_id', team).maybeSingle(),
      ]);
      if (submission.error || documentation.error || note.error) throw submission.error || documentation.error || note.error;
      return { project: project.data, submission: submission.data, documentation: documentation.data, note: note.data };
    }
    const project = mockEligible(edition).find(row => row.id === team);
    if (!project) return null;
    const submission = mockStorage.submissions.find(row =>
      row.team_id === team && row.edition_slug === edition && ['submitted', 'evaluated'].includes(String(row.status)));
    const docs = ((mockStorage as any).projectDocumentationSubmissions || []) as Array<Record<string, any>>;
    const documentation = docs.find(row =>
      row.team_id === team && row.edition_slug === edition && ['submitted', 'reviewed'].includes(row.status));
    return {
      project: pick(project, teamFields), submission: submission ? pick(submission, submissionFields) : null,
      documentation: documentation ? pick(documentation, docFields) : null,
      note: mockNotes.get(keyFor(edition, team, actor)) ?? null,
    };
  }

  async save(edition: string, team: string, actor: string, input: { summary: string; problemStatement: string; revision: number }) {
    this.connection.assertCanExecute();
    const client = this.connection.client;
    if (this.connection.isLive && client) {
      const result = await client.rpc('save_reviewer_research', {
        p_actor: actor, p_edition: edition, p_team: team, p_statement: input.problemStatement,
        p_summary: input.summary, p_revision: input.revision,
      });
      if (result.error) throw result.error;
      return result.data;
    }
    const row = mockEligible(edition).find(row => row.id === team);
    if (!row) throw { code: 'P0002' };
    const key = keyFor(edition, team, actor);
    if (row.problem_statement_title !== input.problemStatement || (mockNotes.get(key)?.revision ?? 0) !== input.revision) {
      throw { code: 'P0001' };
    }
    const saved = { ...input, revision: input.revision + 1, updatedAt: new Date().toISOString() };
    mockNotes.set(key, saved);
    return saved;
  }
}
