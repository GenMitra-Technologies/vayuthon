import { hasConsent } from '../consent.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class ShowcaseService {
  private readonly connection: Pick<DatabaseConnection, 'client'>;
  private readonly db: Pick<DatabaseService, 'getCurrentConsent'>;

  constructor(
    connection: ShowcaseService['connection'],
    db: ShowcaseService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  // ==========================================
  // 3. PUBLIC EXPO GALLERY & COMMUNITY VOTING
  // ==========================================
  async getShowcaseSquads(editionSlug: string, { includeVotes = true } = {}) {
    if (this.connection.client) {
      const client = this.connection.client;
      const teamsQuery = () => client
        .from('teams')
        .select('id, team_name, solution_medium, problem_statement_title, repo_url, demo_video_url, table_number, status, submissions(title, summary, github_url, demo_video_url, live_demo_url, status)')
        .in('status', ['confirmed', 'checked_in'])
        .eq('edition_slug', editionSlug);
      const votesQuery = () => client
        .from('community_votes')
        .select('id, squad_id')
        .eq('edition_slug', editionSlug);

      const teamsData: any[] = [];
      for await (const team of this.readPages(teamsQuery, 'showcase projects')) teamsData.push(team);
      const voteMap = new Map<string, number>();
      if (includeVotes) {
        for await (const vote of this.readPages(votesQuery, 'showcase votes')) {
          if (typeof vote.squad_id !== 'string' || !vote.squad_id) {
            throw new Error('Unable to load showcase votes.');
          }
          voteMap.set(vote.squad_id, (voteMap.get(vote.squad_id) ?? 0) + 1);
        }
      }

      return teamsData.map((team) => {
        const submissions = Array.isArray(team.submissions) ? team.submissions : (team.submissions ? [team.submissions] : []);
        const submission = submissions.find((item: any) => ['submitted', 'evaluated'].includes(item.status));
        return {
          id: team.id,
          name: team.team_name,
          track: team.solution_medium || 'Open Innovation',
          project_title: submission?.title || team.problem_statement_title || team.team_name,
          project_description: submission?.summary || '',
          demo_url: submission?.live_demo_url || null,
          repo_url: submission?.github_url || team.repo_url || null,
          video_url: submission?.demo_video_url || team.demo_video_url || null,
          table_number: team.table_number || null,
          votes: voteMap.get(team.id) ?? 0,
        };
      });
    }

    const teams = (mockStorage.teams as any[]).filter(
      (t) => (t.status === 'confirmed' || t.status === 'checked_in') && (t.edition_slug === editionSlug || !t.edition_slug)
    );

    const voteMap: Record<string, number> = {};
    if (includeVotes) {
      for (const vote of mockStorage.communityVotes as any[]) {
        if (vote.edition_slug === editionSlug) {
          voteMap[vote.squad_id] = (voteMap[vote.squad_id] || 0) + 1;
        }
      }
    }

    return teams.map((t) => {
      const teamName = t.name || t.team_name || 'Builder Squad';
      return {
        id: t.id,
        name: teamName,
        track: t.track || t.solution_medium || 'Open Innovation',
        project_title: t.project_title || t.problem_statement_title || `${teamName} Project`,
        project_description: t.project_description || t.summary || 'Autonomous engineering and software innovation prototype.',
        demo_url: t.demo_url || t.live_demo_url || null,
        repo_url: t.repo_url || t.github_url || null,
        video_url: t.video_url || t.demo_video_url || null,
        table_number: t.table_number || 'Desk TBA',
        votes: voteMap[t.id] || 0,
      };
    });
  }

  private async *readPages<T extends { id: string }>(
    buildQuery: () => {
      order(column: string, options: { ascending: boolean }): ReturnType<typeof buildQuery>;
      gt(column: string, value: string): ReturnType<typeof buildQuery>;
      limit(size: number): PromiseLike<{ data: T[] | null; error: unknown }>;
    },
    description: string,
  ): AsyncGenerator<T> {
    let cursor: string | undefined;
    while (true) {
      let query = buildQuery().order('id', { ascending: true });
      if (cursor !== undefined) query = query.gt('id', cursor);
      const { data, error } = await query.limit(250);
      if (error || !Array.isArray(data)) throw new Error(`Unable to load ${description}.`);
      if (data.length === 0) return;
      for (const row of data) {
        if (!row || typeof row.id !== 'string' || !row.id || (cursor !== undefined && row.id <= cursor)) {
          throw new Error(`Unable to load ${description}.`);
        }
        cursor = row.id;
        yield row;
      }
    }
  }

  async castCommunityVote(editionSlug: string, voterToken: string, squadId: string, voterRole = 'attendee') {
    if (this.connection.client) {
      // Check existing vote
      const { data: existing } = await this.connection.client
        .from('community_votes')
        .select('id')
        .eq('voter_token', voterToken)
        .eq('edition_slug', editionSlug)
        .maybeSingle();

      if (existing) {
        throw new Error('You have already cast your community vote for this event edition.');
      }

      // Check self-vote restriction
      const { data: memberData } = await this.connection.client
        .from('participants')
        .select('team_id,email,confirmation_status')
        .or(`checkin_token.eq.${voterToken},id.eq.${voterToken}`)
        .maybeSingle();

      if (memberData && memberData.team_id === squadId) {
        throw new Error('You cannot vote for your own squad in the community choice award.');
      }

      if (memberData && (memberData.confirmation_status !== 'confirmed' || !hasConsent(await this.db.getCurrentConsent(memberData.email, editionSlug), 'event_processing'))) throw new Error('Confirm your consent before community voting.');
      const { error: insErr } = await this.connection.client
        .from('community_votes')
        .insert({
          voter_token: voterToken,
          squad_id: squadId,
          edition_slug: editionSlug,
          voter_role: voterRole,
        });

      if (insErr) throw new Error(`Vote registration failed: ${insErr.message}`);

      const { count } = await this.connection.client
        .from('community_votes')
        .select('id', { count: 'exact', head: true })
        .eq('squad_id', squadId)
        .eq('edition_slug', editionSlug);

      return { success: true, squadId, totalVotes: count || 1 };
    }

    const alreadyVoted = (mockStorage.communityVotes as any[]).find(
      (v) => v.voter_token === voterToken && v.edition_slug === editionSlug
    );
    if (alreadyVoted) {
      throw new Error('You have already cast your community vote for this event edition.');
    }

    const participant = (mockStorage.participants as any[]).find(
      (p) => p.check_in_token === voterToken || p.id === voterToken || p.token === voterToken
    );
    if (participant && participant.team_id === squadId) {
      throw new Error('You cannot vote for your own squad in the community choice award.');
    }

    if (participant && (participant.confirmation_status !== 'confirmed' || !hasConsent(await this.db.getCurrentConsent(participant.email, editionSlug), 'event_processing'))) throw new Error('Confirm your consent before community voting.');
    (mockStorage.communityVotes as any[]).push({
      id: `vote-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      voter_token: voterToken,
      squad_id: squadId,
      edition_slug: editionSlug,
      voter_role: voterRole,
      created_at: new Date().toISOString(),
    });

    const totalVotes = (mockStorage.communityVotes as any[]).filter(
      (v) => v.squad_id === squadId && v.edition_slug === editionSlug
    ).length;

    return { success: true, squadId, totalVotes };
  }
}
