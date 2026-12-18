import { grantFixtureConsent } from './fixtures/dpdp.mjs';
import { seedRoundFixture } from './helpers/jury-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';

test('New Features: Full Lifecycle Suite', async (t) => {
  const env = {
    USE_MOCK_STORAGE: 'true',
    ALLOW_MOCK_FOR_TESTS: 'true',
    ENVIRONMENT: 'test',
    EDITION_SLUG: '2026',
    ADMIN_API_TOKEN: 'dev_secret_token_change_in_production_32chars_long_minimum',
  };

  const db = new DatabaseService(env);

  // Setup seed squad and participant in mockStorage
  const squadId = 'squad-feat-test-1';
  const participantId = 'part-feat-test-1';
  const participantToken = 'token-feat-test-1';

  // 1. MENTOR HELP TICKETS
  await t.test('1. Mentor Help Tickets: Create, List, Claim, and Resolve', async () => {
    mockStorage.config.status = 'DEVELOPMENT';
    // Register squad in mock storage
    mockStorage.teams.push({
      id: squadId,
      name: 'AeroDrone Squad',
      edition_slug: '2026',
      status: 'confirmed',
      registration_plan: 'team_pass_meals',
      table_number: 'Desk B-14',
      track: 'Robotics and Drones',
      captain_user_id: 'user-cap-1',
      captain_email: 'captain@aerodrone.io',
    });

    const ticket = await db.createMentorTicket(
      squadId,
      '2026',
      {
        title: 'Drone ESC Calibration Issue',
        description: 'Motors 3 and 4 are overheating on PWM pulse signal above 1800us.',
        domain: 'hardware',
        urgency: 'high',
        tableNumber: 'Desk B-14',
      },
      'user-cap-1'
    );

    assert.equal(ticket.title, 'Drone ESC Calibration Issue');
    assert.equal(ticket.status, 'open');
    assert.equal(ticket.table_number, 'Desk B-14');

    // List tickets
    const tickets = await db.getMentorTickets('2026');
    assert.ok(tickets.some((tk) => tk.id === ticket.id));

    // Claim ticket
    const claimed = await db.claimMentorTicket(ticket.id, 'mentor-pro-1');
    assert.equal(claimed.status, 'claimed');
    assert.equal(claimed.claimed_by, 'mentor-pro-1');

    await assert.rejects(db.releaseMentorTicket(ticket.id, 'another-mentor', '2026'));
    await assert.rejects(db.releaseMentorTicket(ticket.id, 'mentor-pro-1', 'another-edition'));

    const released = await db.releaseMentorTicket(ticket.id, 'mentor-pro-1', '2026');
    assert.equal(released.status, 'open');
    assert.equal(released.claimed_by, null);
    assert.equal(released.claimed_at, null);
    await assert.rejects(db.resolveMentorTicket(ticket.id, 'mentor-pro-1'));
    await db.claimMentorTicket(ticket.id, 'mentor-pro-1');

    // Resolve ticket
    const resolved = await db.resolveMentorTicket(ticket.id, 'mentor-pro-1', 'Adjusted PWM frequency to 400Hz and recalibrated end points.');
    assert.equal(resolved.status, 'resolved');
    assert.ok(resolved.resolved_at);
    assert.ok(resolved.resolution_notes.includes('400Hz'));
  });

  // 2. MULTI-MEAL & SWAG REDEMPTIONS
  await t.test('2. Multi-Meal & Swag Redemptions: Verify Single Use and Duplicate Rejection', async () => {
    // Add participant
    const part = {
      id: participantId,
      name: 'Rohan Sharma',
      email: 'rohan@aerodrone.io',
      team_id: squadId,
      edition_slug: '2026',
      confirmation_status: 'confirmed',
      age_category: 'adult',
      check_in_token: participantToken,
      checked_in: true,
      token: participantToken,
    };
    // Save to participants mock
    const existingIdx = mockStorage.participants.findIndex((p) => p.id === participantId);
    if (existingIdx >= 0) mockStorage.participants[existingIdx] = part;
    else mockStorage.participants.push(part);

    // First redemption succeeds
    const dinnerResult = await db.redeemItem('2026', participantToken, 'meal_day1_dinner', 'vol-1', 'Dietary: Veg');
    assert.equal(dinnerResult.success, true);
    assert.equal(dinnerResult.itemType, 'meal_day1_dinner');
    assert.equal(dinnerResult.participantName, 'Rohan Sharma');

    // Duplicate redemption fails once maxCount (1) is reached
    await assert.rejects(
      async () => {
        await db.redeemItem('2026', participantToken, 'meal_day1_dinner', 'vol-1');
      },
      (err) => {
        assert.ok(String(err).includes('maximum redemption limit'));
        return true;
      }
    );

    // Another item succeeds
    const swagResult = await db.redeemItem('2026', participantToken, 'swag_kit', 'vol-1');
    assert.equal(swagResult.success, true);

    // Dynamic configuration test: Admin configures custom items with allowance > 1
    const customItems = [
      { key: 'midnight_pizza_box', label: 'Midnight Pizza & Red Bull', category: 'meal', maxCount: 2, isActive: true },
    ];
    await db.updateRedemptionItems('2026', customItems);

    // First custom redemption
    const pizza1 = await db.redeemItem('2026', participantToken, 'midnight_pizza_box', 'vol-1');
    assert.equal(pizza1.success, true);
    assert.equal(pizza1.remainingCount, 1);

    // Second custom redemption
    const pizza2 = await db.redeemItem('2026', participantToken, 'midnight_pizza_box', 'vol-1');
    assert.equal(pizza2.success, true);
    assert.equal(pizza2.remainingCount, 0);

    // Third attempt exceeds maxCount (2) and is rejected
    await assert.rejects(
      async () => {
        await db.redeemItem('2026', participantToken, 'midnight_pizza_box', 'vol-1');
      },
      (err) => {
        assert.ok(String(err).includes('maximum redemption limit'));
        return true;
      }
    );

    // Stats check
    const stats = await db.getRedemptionStats('2026');
    assert.ok(stats.redemptions['midnight_pizza_box'] >= 2);
  });

  // 3. PUBLIC EXPO GALLERY & COMMUNITY CHOICE VOTING
  await t.test('3. Public Showcase & Community Choice Voting: Anti-sybil & Self-vote Guard', async () => {
    // Showcase squads list
    const squads = await db.getShowcaseSquads('2026');
    assert.ok(squads.length >= 1);
    const aeroSquad = squads.find((s) => s.id === squadId);
    assert.ok(aeroSquad);
    assert.equal(aeroSquad.name, 'AeroDrone Squad');

    // Self voting is rejected
    await assert.rejects(
      async () => {
        await db.castCommunityVote('2026', participantToken, squadId);
      },
      (err) => {
        assert.ok(String(err).includes('cannot vote for your own squad'));
        return true;
      }
    );

    // Legitimate vote from attendee succeeds
    const voterToken = 'attendee-external-ticket-1';
    const voteResult = await db.castCommunityVote('2026', voterToken, squadId);
    assert.equal(voteResult.success, true);
    assert.ok(voteResult.totalVotes >= 1);

    // Duplicate vote from same voter token is rejected
    await assert.rejects(
      async () => {
        await db.castCommunityVote('2026', voterToken, squadId);
      },
      (err) => {
        assert.ok(String(err).includes('already cast your community vote'));
        return true;
      }
    );
  });

  // 4. VERIFIABLE DIGITAL CREDENTIALS
  await t.test('4. Verifiable Digital Credentials: Batch Generation and Public Verification', async (t) => {
    mockStorage.config.status = 'RESULTS_PUBLISHED';
    grantFixtureConsent(mockStorage);
    const publishedPodium = {
      edition_slug: '2026',
      is_published: true,
      created_at: new Date().toISOString(),
      ranking_data: [{ teamId: squadId, teamName: 'AeroDrone Squad', rank: 1 }],
      prize_mappings: [{ teamId: squadId, rank: 1, prizeId: 'prz-1' }],
    };
    const checkedIn = mockStorage.participants.find(row => row.team_id === squadId && row.email === 'rohan@aerodrone.io');
    const priorCheckIn = checkedIn.checked_in_at;
    checkedIn.checked_in_at = new Date().toISOString();
    const project = { id: 'certificate-fixture-submission', team_id: squadId, edition_slug: '2026', status: 'submitted' };
    mockStorage.submissions.push(project);
    mockStorage.podiumLocks.push(publishedPodium);
    t.after(() => {
      mockStorage.podiumLocks = mockStorage.podiumLocks.filter((lock) => lock !== publishedPodium);
      mockStorage.submissions = mockStorage.submissions.filter(row => row !== project);
      checkedIn.checked_in_at = priorCheckIn;
    });
    for (const kind of ['participant', 'winner']) {
      const scope = { kind };
      const preview = await db.previewCertificates('2026', scope);
      assert.ok(preview.recipients.some(recipient => recipient.name === 'Rohan Sharma'));
      const genResult = await db.generateVerifiableCredentials('2026', scope, preview.digest, undefined, 'system_admin');
      assert.ok(genResult.issuedCount >= 1);
    }

    const personal = await db.getParticipantCredentials('rohan@aerodrone.io', '2026');
    assert.deepEqual(personal.map(credential => credential.role).sort(), ['participant', 'winner']);
    const cred = personal.find(credential => credential.role === 'winner');
    assert.ok(cred.id.startsWith('VAYU-2026-'));
    const stored = mockStorage.verifiableCredentials.find(credential => credential.id === cred.id);
    assert.match(stored.verification_hash, /^[0-9a-f]{64}$/);

    // Public verification by ID
    const verified = await db.getVerifiableCredentialById(cred.id);
    assert.ok(verified);
    assert.equal(verified.valid, true);
    assert.equal(verified.recipient_name, 'Rohan Sharma');
    assert.equal(verified.recipient_email, undefined);
  });

  // 5. GRAND FINALE JURY DELIBERATION
  await t.test('5. Grand Finale Jury Deliberation uses real scores and confirms a distinct podium', async () => {
    mockStorage.config.status='FINAL_JURY';
    const ids=[squadId,crypto.randomUUID(),crypto.randomUUID()];
    for (const [i,id] of ids.slice(1).entries()) mockStorage.teams.push({id,team_name:`Finalist ${i}`,edition_slug:'2026',status:'confirmed',domain_tags:[]});
    for (const id of ['judge-1','judge-2']) if(!mockStorage.profiles.some(p=>p.id===id)) mockStorage.profiles.push({id,role:'judge',email:`${id}@example.com`,full_name:id,expertise_domains:[]});
    const round=await seedRoundFixture(db,{kind:'final',teamIds:ids,judgeIds:['judge-1','judge-2'],status:'closed'});
    ids.forEach((team_id,i)=>['judge-1','judge-2'].forEach(judge_id=>mockStorage.evaluations.push({id:crypto.randomUUID(),edition_slug:'2026',round_id:round.id,team_id,judge_id,status:'submitted',score_innovation:24-i,score_feasibility:24-i,score_presentation:24-i,score_impact:24-i,total_score:96-i*4})));
    const session=await db.initJuryDeliberation('2026',ids,'Final deliberation');
    const current=await db.getCurrentJuryDeliberation('2026');
    assert.equal(current.topSquads.length,3);assert.equal(current.topSquads[0].metrics.innovation,9.6);
    await db.castJuryDeliberationVote(session.id,'judge-1',ids[0],'Excellent working demonstration.');
    assert.equal((await db.getCurrentJuryDeliberation('2026')).votesCount,1);
    const podium=ids.map((squadId,i)=>({squadId,rank:i+1,title:`Place ${i+1}`,prizeId:`prz-${i+1}`}));
    const result=await db.certifyJuryDeliberation(session.id,podium,'system_admin','Verified final panel recommendation.');
    assert.equal(result.podiumLock.is_published,false);
    assert.equal((await db.getCurrentJuryDeliberation('2026')).status,'certified');
  });

  // 6. EVENT LIFECYCLE STAGES VERIFICATION
  await t.test('6. Event Lifecycle Stages: Strict Feature Gating by Stage', async () => {
    mockStorage.podiumLocks.length=0; mockStorage.juryDeliberations.length=0;
    const round=await seedRoundFixture(db,{kind:'floor'});
    // 6.1: REGISTRATION_OPEN stage
    await db.updateConfig('2026', { status: 'REGISTRATION_OPEN' });
    let cfg = await db.getEventConfig('2026');
    assert.equal(cfg.status, 'REGISTRATION_OPEN');

    // In REGISTRATION_OPEN, evaluation must be locked
    await assert.rejects(
      async () => {
        await db.submitEvaluation('judge-stage-test', '2026', {
          roundId: round.id,
          teamId: squadId,
          scoreInnov: 20,
          scoreFeas: 20,
          scoreImpact: 20,
          scorePres: 20,
          feedbackText: 'Great prototype demo',
        });
      },
      /Jury scoring is unavailable until the event is in FINAL_JURY or EVALUATION stage/
    );

    // In REGISTRATION_OPEN, deliverable submission must be locked
    await assert.rejects(
      async () => {
        await db.submitProject(squadId, '2026', {
          title: 'Premature Submission',
          summary: 'Cannot submit before hacking starts',
          githubUrl: 'https://github.com/vayu/test',
        });
      },
      /Deliverable submission has not opened yet/
    );

    // In REGISTRATION_OPEN, mentor tickets must be locked
    await assert.rejects(
      async () => {
        await db.createMentorTicket(squadId, '2026', {
          title: 'Early Ticket',
          description: 'Cannot request mentor before event',
          domain: 'hardware',
          urgency: 'low',
        }, 'user-cap-1');
      },
      /Mentor assistance is unavailable until the hacking sprint begins/
    );

    // In REGISTRATION_OPEN, meal/item redemptions must be locked
    await assert.rejects(
      async () => {
        await db.redeemItem('2026', participantToken, 'swag_kit', 'vol-1');
      },
      /Meal and item redemptions are unavailable until on-site event operations begin/
    );

    // 6.2: DEVELOPMENT stage
    await db.updateConfig('2026', { status: 'DEVELOPMENT' });
    cfg = await db.getEventConfig('2026');
    assert.equal(cfg.status, 'DEVELOPMENT');

    // In DEVELOPMENT, jury deliberation must be locked
    await assert.rejects(
      async () => {
        await db.initJuryDeliberation('2026', [squadId, 'squad-feat-test-2']);
      },
      /Close final judging before deliberation/
    );

    // In DEVELOPMENT, digital credentials generation must be locked
    await assert.rejects(
      async () => {
        await db.previewCertificates('2026', { kind: 'participant' });
      },
      /Publish the official event results/
    );

    // In DEVELOPMENT, evaluation is still locked
    await assert.rejects(
      async () => {
        await db.submitEvaluation('judge-stage-test', '2026', {
          roundId: round.id,
          teamId: squadId,
          scoreInnov: 20,
          scoreFeas: 20,
          scoreImpact: 20,
          scorePres: 20,
          feedbackText: 'Great prototype demo',
        });
      },
      /Jury scoring is unavailable until the event is in FINAL_JURY or EVALUATION stage/
    );

    // Feedback release is locked
    await assert.rejects(
      async () => {
        await db.releaseJudgeFeedback('admin-stage-test', '2026');
      },
      /Judge feedback cannot be released before official results are published/
    );

    // 6.3: EVALUATION stage
    await db.updateConfig('2026', { status: 'EVALUATION' });
    cfg = await db.getEventConfig('2026');
    assert.equal(cfg.status, 'EVALUATION');

    // Assign judge to team
    await db.assignStaffToTeam(squadId, 'judge-stage-test', 'jury', 'admin-stage-test');

    // Evaluation succeeds during EVALUATION stage
    const evalResult = await db.submitEvaluation('judge-stage-test', '2026', {
      roundId: round.id,
      teamId: squadId,
      scoreInnovation: 22,
      scoreFeasibility: 23,
      scoreImpact: 21,
      scorePresentation: 24,
      feedbackStrengths: 'Outstanding autonomous navigation system.',
      feedbackImprovements: 'Optimize power draw on heavy sensor loads.',
      feedbackNextSteps: 'Deploy on field hardware testbed.',
      status: 'submitted',
    });
    assert.ok(evalResult);
    assert.equal(evalResult.total_score, 90);

    // 6.4: RESULTS_PUBLISHED stage
    await db.updateConfig('2026', { status: 'RESULTS_PUBLISHED' });
    cfg = await db.getEventConfig('2026');
    assert.equal(cfg.status, 'RESULTS_PUBLISHED');

    // Feedback release succeeds during RESULTS_PUBLISHED stage
    const releaseRes = await db.releaseJudgeFeedback('admin-stage-test', '2026');
    assert.ok(releaseRes.success);
    assert.ok(releaseRes.feedbackReleasedAt);

    // Results API reflects published status
    const publicResults = await db.getPublicOfficialResults('2026');
    assert.equal(publicResults.isPublished, true);

    // In RESULTS_PUBLISHED, deliverables cannot be submitted/overwritten
    await assert.rejects(
      async () => {
        await db.submitProject(squadId, '2026', {
          title: 'Post-Event Submission',
          summary: 'Cannot alter deliverables after results published',
          githubUrl: 'https://github.com/vayu/test',
        });
      },
      /Deliverable submissions are closed for edition 2026/
    );
  });

  // 7. SQUAD ROSTER SELF-SERVICE, LOGISTICS & REIMBURSEMENT RECEIPT
  await t.test('7. Squad Roster Self-Service, Logistics & Reimbursement Receipt', async () => {
    // 7.1: Edit existing participant details
    const updatedPart = await db.updateParticipant(participantId, {
      name: 'Rohan Sharma (Updated)',
      phone: '+919988776655',
      college: 'Chalapathi Institute of Technology',
      degree: 'B.Tech Robotics & AI',
      graduationYear: 2027,
    });
    assert.equal(updatedPart.name, 'Rohan Sharma (Updated)');
    assert.equal(updatedPart.phone, '+919988776655');
    assert.equal(updatedPart.college, 'Chalapathi Institute of Technology');

    // 7.2: Add new teammate to squad
    const newTeammate = await db.addParticipantToSquad(squadId, '2026', {
      name: 'Priya Patel',
      email: 'priya.patel@aerodrone.io',
      phone: '+919876543210',
      college: 'Chalapathi Institute of Technology',
      degree: 'B.Tech ECE',
      graduationYear: 2027,
    });
    assert.ok(newTeammate.id);
    assert.equal(newTeammate.name, 'Priya Patel');
    assert.equal(newTeammate.email, 'priya.patel@aerodrone.io');
    assert.ok(newTeammate.checkin_token);

    // 7.3: Reject duplicate teammate email
    await assert.rejects(
      async () => {
        await db.addParticipantToSquad(squadId, '2026', {
          name: 'Priya Imposter',
          email: 'priya.patel@aerodrone.io',
          phone: '+919876543211',
          college: 'Other College',
          degree: 'B.Tech CSE',
          graduationYear: 2027,
        });
      },
      /already registered in a squad/
    );

    // 7.4: Wi-Fi credentials in event config
    const config = await db.getEventConfig('2026');
    assert.ok(config.wifi_ssid);
    assert.ok(config.wifi_password);
    assert.ok(config.venue_zone);
  });
});
