import { readAllPages } from '../paged-query.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

function verifiedCoordinatorCount(count: number | null): number {
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
    throw new Error('Unable to verify coordinator counts. Please retry.');
  }
  return count;
}

export class CoordinatorOperationsService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<DatabaseService, 'setCoordinatorCapabilities'>;

  constructor(
    connection: CoordinatorOperationsService['connection'],
    db: CoordinatorOperationsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async getCoordinatorOverview(coordinatorId: string, editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const [assignmentsResult, incidentsResult, squadsResult, buildersResult, visitorsResult] = await Promise.all([
        this.connection.client.from('coordinator_assignments').select('id, assignment_type, zone, shift_start, shift_end, instructions, status, completion_note, updated_at').eq('edition_slug', editionSlug).eq('coordinator_id', coordinatorId).order('shift_start', { ascending: true, nullsFirst: false }),
        this.connection.client.from('operational_incidents').select('id, title, description, zone, severity, status, created_at, updated_at').eq('edition_slug', editionSlug).or(`reported_by.eq.${coordinatorId},assigned_to.eq.${coordinatorId}`).order('created_at', { ascending: false }).limit(30),
        this.connection.client.from('teams').select('id', { count: 'exact', head: true }).eq('edition_slug', editionSlug),
        this.connection.client.from('participants').select('id', { count: 'exact', head: true }).eq('edition_slug', editionSlug),
        this.connection.client.from('visitors').select('id', { count: 'exact', head: true }).eq('edition_slug', editionSlug).not('verified_at', 'is', null),
      ]);
      for (const result of [assignmentsResult, incidentsResult, squadsResult, buildersResult, visitorsResult]) if (result.error) throw new Error(result.error.message);
      if (!Array.isArray(assignmentsResult.data) || !Array.isArray(incidentsResult.data)) {
        throw new Error('Unable to load coordinator overview. Please retry.');
      }
      return {
        assignments: assignmentsResult.data,
        incidents: incidentsResult.data,
        counts: {
          squads: verifiedCoordinatorCount(squadsResult.count),
          builders: verifiedCoordinatorCount(buildersResult.count),
          verifiedVisitors: verifiedCoordinatorCount(visitorsResult.count),
        },
      };
    }
    const assignments = mockStorage.coordinatorAssignments.filter((item: any) => item.edition_slug === editionSlug && item.coordinator_id === coordinatorId);
    const incidents = mockStorage.operationalIncidents.filter((item: any) => item.edition_slug === editionSlug && (item.reported_by === coordinatorId || item.assigned_to === coordinatorId));
    return { assignments, incidents, counts: { squads: mockStorage.teams.filter((team: any) => team.edition_slug === editionSlug).length, builders: mockStorage.participants.length, verifiedVisitors: ((mockStorage as any).visitors || []).filter((visitor: any) => visitor.edition_slug === editionSlug && visitor.verified_at).length } };
  }

  async getCoordinatorSummary(editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const [squadsResult, buildersResult, visitorsResult] = await Promise.all([
        this.connection.client.from('teams').select('id', { count: 'exact', head: true }).eq('edition_slug', editionSlug),
        this.connection.client.from('participants').select('id', { count: 'exact', head: true }).eq('edition_slug', editionSlug),
        this.connection.client.from('visitors').select('id', { count: 'exact', head: true }).eq('edition_slug', editionSlug).not('verified_at', 'is', null),
      ]);
      for (const result of [squadsResult, buildersResult, visitorsResult]) if (result.error) throw new Error(result.error.message);
      return {
        squads: verifiedCoordinatorCount(squadsResult.count),
        builders: verifiedCoordinatorCount(buildersResult.count),
        verifiedVisitors: verifiedCoordinatorCount(visitorsResult.count),
      };
    }
    return { squads: mockStorage.teams.filter((team: any) => team.edition_slug === editionSlug).length, builders: mockStorage.participants.length, verifiedVisitors: ((mockStorage as any).visitors || []).filter((visitor: any) => visitor.edition_slug === editionSlug && visitor.verified_at).length };
  }

  async listCoordinatorAssignments(coordinatorId: string, editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('coordinator_assignments').select('id, assignment_type, zone, shift_start, shift_end, instructions, status, completion_note, updated_at').eq('edition_slug', editionSlug).eq('coordinator_id', coordinatorId).order('shift_start', { ascending: true, nullsFirst: false });
      if (error) throw new Error(error.message);
      return data || [];
    }
    return mockStorage.coordinatorAssignments.filter((item: any) => item.edition_slug === editionSlug && item.coordinator_id === coordinatorId);
  }

  async listCoordinatorIncidents(coordinatorId: string, editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const client = this.connection.client;
      return readAllPages((from, to) => client.from('operational_incidents')
        .select('id, title, description, zone, severity, status, created_at, updated_at', { count: 'exact' })
        .eq('edition_slug', editionSlug)
        .or(`reported_by.eq.${coordinatorId},assigned_to.eq.${coordinatorId}`)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to), 'coordinator incidents');
    }
    return mockStorage.operationalIncidents.filter((item: any) => item.edition_slug === editionSlug && (item.reported_by === coordinatorId || item.assigned_to === coordinatorId));
  }

  async updateCoordinatorAssignment(id: string, coordinatorId: string, status: string, completionNote?: string) {
    this.connection.assertCanExecute();
    const changes = {
      status,
      ...(completionNote === undefined ? {} : { completion_note: completionNote || null }),
      updated_at: new Date().toISOString(),
    };
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('coordinator_assignments').update(changes).eq('id', id).eq('coordinator_id', coordinatorId).select('id, assignment_type, zone, shift_start, shift_end, instructions, status, completion_note, updated_at').maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    const assignment = mockStorage.coordinatorAssignments.find((item: any) => item.id === id && item.coordinator_id === coordinatorId) as any;
    if (assignment) Object.assign(assignment, changes);
    return assignment || null;
  }

  async createCoordinatorAssignment(params: { editionSlug: string; coordinatorId?: string | null; assignmentType: string; zone: string; shiftStart?: string | null; shiftEnd?: string | null; instructions: string; createdBy: string }) {
    this.connection.assertCanExecute();
    const record = { edition_slug: params.editionSlug, coordinator_id: params.coordinatorId || null, assignment_type: params.assignmentType, zone: params.zone, shift_start: params.shiftStart || null, shift_end: params.shiftEnd || null, instructions: params.instructions, created_by: params.createdBy };
    if (this.connection.isLive && this.connection.client) { const { data, error } = await this.connection.client.from('coordinator_assignments').insert(record).select().single(); if (error) throw new Error(error.message); return data; }
    const assignment = { id: `coord_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, ...record, status: params.coordinatorId ? 'assigned' : 'unassigned', completion_note: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }; mockStorage.coordinatorAssignments.push(assignment); return assignment;
  }

  async reassignCoordinatorAssignment(id: string, coordinatorId?: string | null) {
    this.connection.assertCanExecute();
    const changes = { coordinator_id: coordinatorId || null, status: coordinatorId ? 'assigned' : 'unassigned', completion_note: null, updated_at: new Date().toISOString() };
    if (this.connection.isLive && this.connection.client) { const { data, error } = await this.connection.client.from('coordinator_assignments').update(changes).eq('id', id).select().maybeSingle(); if (error) throw new Error(error.message); return data; }
    const assignment = mockStorage.coordinatorAssignments.find((item: any) => item.id === id) as any; if (assignment) Object.assign(assignment, changes); return assignment || null;
  }

  async removeCoordinatorAssignment(id: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) { const { error, count } = await this.connection.client.from('coordinator_assignments').delete({ count: 'exact' }).eq('id', id); if (error) throw new Error(error.message); return (count || 0) > 0; }
    const index = mockStorage.coordinatorAssignments.findIndex((item: any) => item.id === id); if (index < 0) return false; mockStorage.coordinatorAssignments.splice(index, 1); return true;
  }

  async getCoordinatorCapabilities(coordinatorId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('coordinator_capabilities').select('can_manage_operations, can_manage_content').eq('coordinator_id', coordinatorId).maybeSingle();
      if (error) throw new Error(error.message);
      return data || { can_manage_operations: true, can_manage_content: false };
    }
    return mockStorage.coordinatorCapabilities[coordinatorId] || { can_manage_operations: true, can_manage_content: false };
  }

  async listCoordinatorCapabilities(coordinatorIds: string[]) {
    this.connection.assertCanExecute();
    if (!coordinatorIds.length) return {} as Record<string, any>;
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('coordinator_capabilities').select('coordinator_id, can_manage_operations, can_manage_content').in('coordinator_id', coordinatorIds);
      if (error) throw new Error(error.message);
      return Object.fromEntries((data || []).map((item: any) => [item.coordinator_id, item]));
    }
    return Object.fromEntries(coordinatorIds.map((id) => [id, mockStorage.coordinatorCapabilities[id] || { can_manage_operations: true, can_manage_content: false }]));
  }

  async setCoordinatorCapabilities(coordinatorId: string, capabilities: { canManageOperations: boolean; canManageContent: boolean }) {
    this.connection.assertCanExecute();
    const record = { coordinator_id: coordinatorId, can_manage_operations: capabilities.canManageOperations, can_manage_content: capabilities.canManageContent, updated_at: new Date().toISOString() };
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('coordinator_capabilities').upsert(record).select('can_manage_operations, can_manage_content').single();
      if (error) throw new Error(error.message);
      return data;
    }
    mockStorage.coordinatorCapabilities[coordinatorId] = record;
    return record;
  }

  async listCoordinatorOperations(editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const client = this.connection.client;
      const [assignments, incidents] = await Promise.all([
        readAllPages((from, to) => client.from('coordinator_assignments')
          .select('*', { count: 'exact' }).eq('edition_slug', editionSlug)
          .order('created_at', { ascending: false }).order('id', { ascending: false })
          .range(from, to), 'coordinator tasks'),
        readAllPages((from, to) => client.from('operational_incidents')
          .select('*', { count: 'exact' }).eq('edition_slug', editionSlug)
          .order('created_at', { ascending: false }).order('id', { ascending: false })
          .range(from, to), 'operational incidents'),
      ]);
      return { assignments, incidents };
    }
    return { assignments: mockStorage.coordinatorAssignments.filter((item: any) => item.edition_slug === editionSlug), incidents: mockStorage.operationalIncidents.filter((item: any) => item.edition_slug === editionSlug) };
  }

  async createOperationalIncident(params: { editionSlug: string; title: string; description: string; zone: string; severity: string; reportedBy: string }) {
    this.connection.assertCanExecute();
    const record = { edition_slug: params.editionSlug, title: params.title, description: params.description, zone: params.zone, severity: params.severity, reported_by: params.reportedBy };
    if (this.connection.isLive && this.connection.client) { const { data, error } = await this.connection.client.from('operational_incidents').insert(record).select().single(); if (error) throw new Error(error.message); return data; }
    const incident = { id: `incident_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, ...record, status: 'open', assigned_to: null, resolution_note: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }; mockStorage.operationalIncidents.push(incident); return incident;
  }

  async updateOperationalIncident(id: string, updates: Record<string, unknown>) {
    this.connection.assertCanExecute();
    const changes = { ...updates, updated_at: new Date().toISOString() };
    if (this.connection.isLive && this.connection.client) { const { data, error } = await this.connection.client.from('operational_incidents').update(changes).eq('id', id).select().maybeSingle(); if (error) throw new Error(error.message); return data; }
    const incident = mockStorage.operationalIncidents.find((item: any) => item.id === id) as any; if (incident) Object.assign(incident, changes); return incident || null;
  }

  // ==========================================================================
  // SQUAD COMPLAINTS & COORDINATOR DISCIPLINARY ACTIONS
  // ==========================================================================
  async createSquadComplaint(params: {
    editionSlug: string;
    teamId: string;
    submittedBy: string;
    category: string;
    severity?: string;
    title: string;
    description: string;
    zoneOrTable?: string;
  }) {
    this.connection.assertCanExecute();
    const record = {
      edition_slug: params.editionSlug,
      team_id: params.teamId,
      submitted_by: params.submittedBy,
      category: params.category,
      severity: params.severity || 'medium',
      title: params.title,
      description: params.description,
      zone_or_table: params.zoneOrTable || '',
      status: 'open',
    };
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('squad_complaints')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data;
    }
    const complaint = {
      id: `complaint_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      ...record,
      assigned_coordinator_id: null,
      coordinator_instructions: null,
      action_taken_type: null,
      resolution_note: null,
      internal_admin_notes: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      resolved_at: null,
    };
    mockStorage.squadComplaints.push(complaint);
    return complaint;
  }

  async getSquadComplaints(teamId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('squad_complaints')
        .select(`
          id, category, severity, title, description, zone_or_table, status,
          action_taken_type, resolution_note, created_at, updated_at, resolved_at,
          assigned_coordinator:profiles!assigned_coordinator_id(id, full_name)
        `)
        .eq('team_id', teamId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data || [];
    }
    return mockStorage.squadComplaints
      .filter((c: any) => c.team_id === teamId)
      .map((c: any) => ({
        id: c.id,
        category: c.category,
        severity: c.severity,
        title: c.title,
        description: c.description,
        zone_or_table: c.zone_or_table,
        status: c.status,
        action_taken_type: c.action_taken_type,
        resolution_note: c.resolution_note,
        created_at: c.created_at,
        updated_at: c.updated_at,
        resolved_at: c.resolved_at,
        assigned_coordinator: c.assigned_coordinator_id ? { id: c.assigned_coordinator_id, full_name: 'Assigned Coordinator' } : null,
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async listAdminComplaints(editionSlug: string, filters?: { status?: string; category?: string; severity?: string }) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const client = this.connection.client;
      return readAllPages((from, to) => {
        let query = client.from('squad_complaints')
          .select(`
            *,
            team:teams(id, team_name, table_number),
            complainant:profiles!submitted_by(id, full_name, email, phone),
            coordinator:profiles!assigned_coordinator_id(id, full_name, email)
          `, { count: 'exact' })
          .eq('edition_slug', editionSlug);
        if (filters?.status) query = query.eq('status', filters.status);
        if (filters?.category) query = query.eq('category', filters.category);
        if (filters?.severity) query = query.eq('severity', filters.severity);
        return query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to);
      }, 'complaints');
    }
    return mockStorage.squadComplaints
      .filter((c: any) => {
        if (c.edition_slug !== editionSlug) return false;
        if (filters?.status && c.status !== filters.status) return false;
        if (filters?.category && c.category !== filters.category) return false;
        if (filters?.severity && c.severity !== filters.severity) return false;
        return true;
      })
      .map((c: any) => {
        const team = (mockStorage as any).teams?.find?.((t: any) => t.id === c.team_id) || { id: c.team_id, team_name: 'Squad ' + c.team_id.slice(0, 4), table_number: c.zone_or_table };
        return {
          ...c,
          team,
          complainant: { id: c.submitted_by, full_name: 'Builder', email: 'builder@example.com' },
          coordinator: c.assigned_coordinator_id ? { id: c.assigned_coordinator_id, full_name: 'Coordinator', email: 'coord@example.com' } : null,
        };
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async updateSquadComplaint(id: string, updates: {
    status?: string;
    assignedCoordinatorId?: string | null;
    coordinatorInstructions?: string | null;
    actionTakenType?: string;
    resolutionNote?: string | null;
    internalAdminNotes?: string | null;
  }) {
    this.connection.assertCanExecute();
    const changes: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (updates.status !== undefined) {
      changes.status = updates.status;
      if (updates.status === 'resolved') {
        changes.resolved_at = new Date().toISOString();
      }
    }
    if (updates.assignedCoordinatorId !== undefined) changes.assigned_coordinator_id = updates.assignedCoordinatorId;
    if (updates.coordinatorInstructions !== undefined) changes.coordinator_instructions = updates.coordinatorInstructions;
    if (updates.actionTakenType !== undefined) changes.action_taken_type = updates.actionTakenType;
    if (updates.resolutionNote !== undefined) changes.resolution_note = updates.resolutionNote;
    if (updates.internalAdminNotes !== undefined) changes.internal_admin_notes = updates.internalAdminNotes;

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('squad_complaints')
        .update(changes)
        .eq('id', id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    const complaint = mockStorage.squadComplaints.find((c: any) => c.id === id) as any;
    if (complaint) {
      Object.assign(complaint, changes);
    }
    return complaint || null;
  }

  async recordCoordinatorAction(params: {
    editionSlug: string;
    coordinatorId: string;
    adminId: string;
    actionType: string;
    reason: string;
    complaintId?: string;
    newZone?: string;
    metadata?: Record<string, unknown>;
  }) {
    this.connection.assertCanExecute();
    const record = {
      edition_slug: params.editionSlug,
      coordinator_id: params.coordinatorId,
      admin_id: params.adminId,
      action_type: params.actionType,
      reason: params.reason,
      complaint_id: params.complaintId || null,
      new_zone: params.newZone || null,
      metadata: params.metadata || {},
    };

    if (params.actionType === 'revoke_operations') {
      await this.db.setCoordinatorCapabilities(params.coordinatorId, { canManageOperations: false, canManageContent: false });
    }

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('coordinator_actions')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data;
    }
    const action = {
      id: `coord_act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      ...record,
      created_at: new Date().toISOString(),
    };
    mockStorage.coordinatorActions.push(action);
    return action;
  }

  async listCoordinatorActions(editionSlug: string, coordinatorId?: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const client = this.connection.client;
      return readAllPages((from, to) => {
        let query = client.from('coordinator_actions')
          .select(`
            *,
            coordinator:profiles!coordinator_id(id, full_name, email),
            admin:profiles!admin_id(id, full_name, email),
            complaint:squad_complaints!complaint_id(id, title, category, severity)
          `, { count: 'exact' })
          .eq('edition_slug', editionSlug);
        if (coordinatorId) query = query.eq('coordinator_id', coordinatorId);
        return query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to);
      }, 'coordinator action history');
    }
    return mockStorage.coordinatorActions
      .filter((a: any) => {
        if (a.edition_slug !== editionSlug) return false;
        if (coordinatorId && a.coordinator_id !== coordinatorId) return false;
        return true;
      })
      .map((a: any) => ({
        ...a,
        coordinator: { id: a.coordinator_id, full_name: 'Coordinator', email: 'coord@example.com' },
        admin: { id: a.admin_id, full_name: 'Admin', email: 'admin@example.com' },
        complaint: a.complaint_id ? { id: a.complaint_id, title: 'Sample Complaint', category: 'coordinator_conduct', severity: 'high' } : null,
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
}
