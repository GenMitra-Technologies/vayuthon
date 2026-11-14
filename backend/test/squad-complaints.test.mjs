import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';

test('Squad Complaints & Coordinator Disciplinary Actions Architecture', async (t) => {
  const env = {
    USE_MOCK_STORAGE: 'true',
    ALLOW_MOCK_FOR_TESTS: 'true',
    ENVIRONMENT: 'test',
    EDITION_SLUG: '2026',
    ADMIN_API_TOKEN: 'dev_secret_token_change_in_production_32chars_long_minimum',
  };
  const db = new DatabaseService(env);

  const squadId = 'squad-complaint-test-1';
  const otherSquadId = 'squad-complaint-test-2';
  const builderId = 'builder-user-1';
  const coordinatorId = 'coord-user-1';
  const adminId = 'admin-user-1';

  mockStorage.profiles = [
    {
      id: builderId,
      full_name: 'Rohit Sharma',
      email: 'rohit@builder.test',
      role: 'captain',
    },
    {
      id: coordinatorId,
      full_name: 'Vikas Rao',
      email: 'vikas@coordinator.test',
      role: 'coordinator',
    },
    {
      id: adminId,
      full_name: 'Chief Admin',
      email: 'admin@vayuthon.test',
      role: 'super_admin',
    },
  ];

  mockStorage.teams = [
    {
      id: squadId,
      team_name: 'CyberNavigators',
      table_number: 'Table 24',
      edition_slug: '2026',
    },
    {
      id: otherSquadId,
      team_name: 'QuantumBuilders',
      table_number: 'Table 12',
      edition_slug: '2026',
    },
  ];

  mockStorage.squadComplaints = [];
  mockStorage.coordinatorActions = [];

  let powerComplaintId;
  let conductComplaintId;

  await t.test('1. Squad member submits power/facility concern', async () => {
    const complaint = await db.createSquadComplaint({
      editionSlug: '2026',
      teamId: squadId,
      submittedBy: builderId,
      category: 'facility_power',
      severity: 'high',
      title: 'Tripping power outlet at Table 24',
      description: 'The surge protector trips every time we plug in the laptop chargers and GPU dev kit.',
      zoneOrTable: 'Table 24, Zone B',
    });

    assert.ok(complaint.id);
    assert.equal(complaint.category, 'facility_power');
    assert.equal(complaint.severity, 'high');
    assert.equal(complaint.status, 'open');
    powerComplaintId = complaint.id;
  });

  await t.test('2. Squad member submits coordinator conduct complaint', async () => {
    const complaint = await db.createSquadComplaint({
      editionSlug: '2026',
      teamId: squadId,
      submittedBy: builderId,
      category: 'coordinator_conduct',
      severity: 'critical',
      title: 'Floor coordinator dismissed hardware safety question',
      description: 'Coordinator Vikas refused to call the electrician desk and told us to fix the wire ourselves.',
      zoneOrTable: 'Table 24, Zone B',
    });

    assert.ok(complaint.id);
    assert.equal(complaint.category, 'coordinator_conduct');
    assert.equal(complaint.severity, 'critical');
    assert.equal(complaint.status, 'open');
    conductComplaintId = complaint.id;
  });

  await t.test('3. Squad retrieves own complaints and data isolation is enforced', async () => {
    const squadComplaints = await db.getSquadComplaints(squadId);
    assert.equal(squadComplaints.length, 2);

    const otherSquadComplaints = await db.getSquadComplaints(otherSquadId);
    assert.equal(otherSquadComplaints.length, 0);
  });

  await t.test('4. Admin filters complaints by category and severity', async () => {
    const all = await db.listAdminComplaints('2026');
    assert.equal(all.length, 2);

    const conductOnly = await db.listAdminComplaints('2026', { category: 'coordinator_conduct' });
    assert.equal(conductOnly.length, 1);
    assert.equal(conductOnly[0].id, conductComplaintId);

    const criticalOnly = await db.listAdminComplaints('2026', { severity: 'critical' });
    assert.equal(criticalOnly.length, 1);
    assert.equal(criticalOnly[0].id, conductComplaintId);
  });

  await t.test('5. Admin assigns power complaint to coordinator', async () => {
    const updated = await db.updateSquadComplaint(powerComplaintId, {
      status: 'assigned',
      assignedCoordinatorId: coordinatorId,
      coordinatorInstructions: 'Inspect Table 24 immediately with maintenance electrician and replace surge box.',
    });

    assert.equal(updated.status, 'assigned');
    assert.equal(updated.assigned_coordinator_id, coordinatorId);
    assert.ok(updated.coordinator_instructions.includes('Inspect Table 24'));
  });

  await t.test('6. Admin resolves complaint with note visible to squad', async () => {
    const resolved = await db.updateSquadComplaint(powerComplaintId, {
      status: 'resolved',
      actionTakenType: 'issue_resolved',
      resolutionNote: 'Electrician dispatched; new 16A extension board installed and verified with squad captain.',
      internalAdminNotes: 'Zone B circuit overload cleared.',
    });

    assert.equal(resolved.status, 'resolved');
    assert.equal(resolved.action_taken_type, 'issue_resolved');
    assert.ok(resolved.resolved_at);

    // Verify squad view reflects resolution note
    const squadComplaints = await db.getSquadComplaints(squadId);
    const powerRecord = squadComplaints.find((c) => c.id === powerComplaintId);
    assert.equal(powerRecord.status, 'resolved');
    assert.ok(powerRecord.resolution_note.includes('new 16A extension board installed'));
  });

  await t.test('7. Admin takes disciplinary action against coordinator', async () => {
    // Admin issues warning and revokes operations capability due to conduct complaint
    const action = await db.recordCoordinatorAction({
      editionSlug: '2026',
      coordinatorId,
      adminId,
      actionType: 'warning',
      reason: 'Unacceptable handling of electrical safety report at Table 24. Advised builder to self-repair wires.',
      complaintId: conductComplaintId,
      metadata: { severity: 'critical', incidentTime: new Date().toISOString() },
    });

    assert.ok(action.id);
    assert.equal(action.action_type, 'warning');
    assert.equal(action.coordinator_id, coordinatorId);
    assert.equal(action.admin_id, adminId);

    // Also reassign or revoke operations capability
    const revokeAction = await db.recordCoordinatorAction({
      editionSlug: '2026',
      coordinatorId,
      adminId,
      actionType: 'revoke_operations',
      reason: 'Operations privileges suspended pending safety briefing review.',
      complaintId: conductComplaintId,
    });

    assert.equal(revokeAction.action_type, 'revoke_operations');

    // Verify coordinator capability was automatically revoked in db
    const caps = await db.getCoordinatorCapabilities(coordinatorId);
    assert.equal(caps.can_manage_operations, false);
  });

  await t.test('8. Admin lists coordinator action audit history', async () => {
    const actions = await db.listCoordinatorActions('2026', coordinatorId);
    assert.equal(actions.length, 2);
    assert.ok(actions.some((a) => a.action_type === 'warning'));
    assert.ok(actions.some((a) => a.action_type === 'revoke_operations'));
  });
});
