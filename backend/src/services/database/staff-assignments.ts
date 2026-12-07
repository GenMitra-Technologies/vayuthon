import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

const mockMentorNotes = new WeakMap<Record<string, unknown>, string>();

export class StaffAssignmentsService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<DatabaseService, 'listAssignedTeamIds'>;

  constructor(
    connection: StaffAssignmentsService['connection'],
    db: StaffAssignmentsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async listTeamsForMentor(mentorId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const teamIds = await this.db.listAssignedTeamIds(mentorId, 'mentor');
      if (!teamIds.length) return [];

      const { data: teams, error } = await this.connection.client
        .from('teams')
        .select(`
          id, team_name, problem_statement_title, solution_medium, status,
          hardware_details, captain_name, captain_email,
          submissions(title, summary, github_url, demo_video_url, live_demo_url, source_archive_url, evidence_url, results_summary, tech_stack),
          participants(name, email, college, is_captain)
        `)
        .in('id', teamIds)
        .order('team_name', { ascending: true });

      if (error) throw new Error(`Database error listing teams for mentor: ${error.message}`);
      return teams || [];
    }

    return [];
  }

  async listAssignedTeamIds(staffId: string, assignmentType: 'mentor' | 'jury') {
    this.connection.assertCanExecute();
    if (!this.connection.isLive || !this.connection.client) {
      return mockStorage.staffAssignments
        .filter((assignment: any) => assignment.staff_id === staffId && assignment.assignment_type === assignmentType)
        .map((assignment: any) => assignment.team_id as string);
    }

    const { data, error } = await this.connection.client
      .from('team_staff_assignments')
      .select('team_id')
      .eq('staff_id', staffId)
      .eq('assignment_type', assignmentType);
    if (error) throw new Error(`Database error listing staff assignments: ${error.message}`);
    return (data || []).map((assignment: any) => assignment.team_id);
  }

  async isAssignedToTeam(teamId: string, staffId: string, assignmentType: 'mentor' | 'jury') {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('team_staff_assignments')
        .select('id')
        .eq('team_id', teamId)
        .eq('staff_id', staffId)
        .eq('assignment_type', assignmentType)
        .maybeSingle();
      if (error) throw new Error(`Database error checking staff assignment: ${error.message}`);
      return Boolean(data);
    }
    return mockStorage.staffAssignments.some((assignment: any) =>
      assignment.team_id === teamId && assignment.staff_id === staffId && assignment.assignment_type === assignmentType
    );
  }

  async listMentorAdvisoryNotes(staffId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('mentor_advisory_notes')
        .select('team_id, note').eq('staff_id', staffId);
      if (error) throw new Error('Unable to load private mentor notes.');
      return (data || []).map(row => ({ teamId: row.team_id as string, note: row.note as string }));
    }
    return mockStorage.staffAssignments
      .filter(row => row.staff_id === staffId && row.assignment_type === 'mentor' && mockMentorNotes.has(row))
      .map(row => ({ teamId: row.team_id as string, note: mockMentorNotes.get(row)! }));
  }

  async saveMentorAdvisoryNote(teamId: string, staffId: string, note: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('mentor_advisory_notes')
        .upsert({ team_id: teamId, staff_id: staffId, assignment_type: 'mentor', note }, { onConflict: 'staff_id,team_id' })
        .select('team_id, note').single();
      // The FK checks the assignment atomically, even if access changes mid-request.
      if (error?.code === '23503') return null;
      if (error || !data) throw new Error('Unable to save this private mentor note.');
      return { teamId: data.team_id as string, note: data.note as string };
    }
    const assignment = mockStorage.staffAssignments.find(row =>
      row.team_id === teamId && row.staff_id === staffId && row.assignment_type === 'mentor'
    );
    if (!assignment) return null;
    mockMentorNotes.set(assignment, note);
    return { teamId, note };
  }

  async assignStaffToTeam(teamId: string, staffId: string, assignmentType: 'mentor' | 'jury', createdBy: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('team_staff_assignments').upsert(
        { team_id: teamId, staff_id: staffId, assignment_type: assignmentType, created_by: createdBy },
        { onConflict: 'team_id,staff_id,assignment_type' }
      ).select().single();
      if (error) throw new Error(`Database error assigning staff: ${error.message}`);
      return data;
    }
    const existing = mockStorage.staffAssignments.find((assignment: any) =>
      assignment.team_id === teamId && assignment.staff_id === staffId && assignment.assignment_type === assignmentType
    );
    if (existing) return existing;
    const assignment = {
      id: `assignment_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      team_id: teamId,
      staff_id: staffId,
      assignment_type: assignmentType,
      created_by: createdBy,
      created_at: new Date().toISOString(),
    };
    mockStorage.staffAssignments.push(assignment);
    return assignment;
  }

  async removeStaffAssignment(teamId: string, staffId: string, assignmentType: 'mentor' | 'jury') {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client.from('team_staff_assignments').delete()
        .eq('team_id', teamId).eq('staff_id', staffId).eq('assignment_type', assignmentType);
      if (error) throw new Error(`Database error removing staff assignment: ${error.message}`);
      return;
    }
    const assignmentIndex = mockStorage.staffAssignments.findIndex((assignment: any) =>
      assignment.team_id === teamId && assignment.staff_id === staffId && assignment.assignment_type === assignmentType
    );
    if (assignmentIndex >= 0) mockStorage.staffAssignments.splice(assignmentIndex, 1);
  }
}
