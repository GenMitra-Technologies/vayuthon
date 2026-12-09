import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import app from '../src/index.ts';
import { mockStorage, DatabaseService } from '../src/services/supabase.ts';
import { requiredConsents, consentTestSalt, grantFixtureConsent } from './fixtures/dpdp.mjs';

test('COMPLETE SQUAD & PARTICIPANT WORKFLOW SUITE', async (t) => {
  const env = {
    USE_MOCK_STORAGE: 'true',
    ENVIRONMENT: 'test',
    EDITION_SLUG: '2026',
    ADMIN_API_TOKEN: 'dev_secret_token_change_in_production_32chars_long_minimum',
    CONSENT_HASH_SALT: consentTestSalt,
    ALLOW_SIMULATED_PAYMENTS: 'true',
  };

  const db = new DatabaseService(env);

  // Setup initial mock configuration
  const previousConfigStatus = mockStorage.config.status;
  Object.assign(mockStorage.config, {
    status: 'REGISTRATION_OPEN',
    public_checkout_enabled: true,
    registration_fee: 499,
    min_team_size: 1,
    max_team_size: 5,
    fee_unit: 'per_team',
    currency: 'INR',
    enabled_payment_gateways: ['razorpay', 'cashfree'],
    wifi_ssid: 'Chalapathi-Vayuthon-5G',
    wifi_password: 'innovate@vayu2026',
    venue_zone: 'Ground Floor Innovation Labs',
    venue_name: 'Chalapathi University, Guntur, AP',
    venue_address: 'Chalapathi University Campus, AR Nagar, Mothadaka, Guntur - 522016, Andhra Pradesh',
    contact_email: 'partnerships@genmitra.com',
    contact_phone: '+91 7399994699',
  });

  const captainUser = {
    id: 'user-cap-suite',
    email: 'captain.suite@vayuthon.test',
    fullName: 'Captain Kumar',
    role: 'captain',
  };

  const memberStudent = {
    id: 'user-mem-student',
    email: 'student.suite@vayuthon.test',
    fullName: 'Student Sharma',
    role: 'participant',
  };

  const memberAlumni = {
    id: 'user-mem-alumni',
    email: 'alumni.suite@vayuthon.test',
    fullName: 'Alumni Reddy',
    role: 'participant',
  };

  const memberProfessional = {
    id: 'user-mem-pro',
    email: 'pro.suite@vayuthon.test',
    fullName: 'Professional Rao',
    role: 'participant',
  };

  const memberIndependent = {
    id: 'user-mem-ind',
    email: 'ind.suite@vayuthon.test',
    fullName: 'Independent Verma',
    role: 'participant',
  };

  mockStorage.profiles.push(
    { id: captainUser.id, email: captainUser.email, full_name: captainUser.fullName, role: captainUser.role },
    { id: memberStudent.id, email: memberStudent.email, full_name: memberStudent.fullName, role: memberStudent.role },
    { id: memberAlumni.id, email: memberAlumni.email, full_name: memberAlumni.fullName, role: memberAlumni.role },
    { id: memberProfessional.id, email: memberProfessional.email, full_name: memberProfessional.fullName, role: memberProfessional.role },
    { id: memberIndependent.id, email: memberIndependent.email, full_name: memberIndependent.fullName, role: memberIndependent.role },
  );
  mockStorage.profiles.forEach((profile) => { if (profile.id === 'user-cap-suite') profile.email = captainUser.email; });
  mockStorage.users.push(captainUser, memberStudent, memberAlumni, memberProfessional, memberIndependent);
  // Link the registration captain to the already provisioned mock account.
  const registeredCaptainProfile = mockStorage.profiles.find((profile) => profile.email === captainUser.email);
  if (registeredCaptainProfile) registeredCaptainProfile.id = captainUser.id;

  const authHeader = (u) => ({
    Authorization: `Bearer mock-jwt-${u.id}`,
    'Content-Type': 'application/json',
  });

  let teamId = '';
  let studentPartId = '';
  let alumniPartId = '';
  let proPartId = '';
  let indPartId = '';
  let captainPartId = '';

  // -------------------------------------------------------------
  // FEATURE 1: REGISTRATION & MIXED AFFILIATIONS
  // -------------------------------------------------------------
  await t.test('1. Registration: Mixed affiliations, validation guards, and persistence', async () => {
    // 1.1: Validation failure when student omits college
    const invalidStudentRes = await app.request('/api/registrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamName: 'Invalid Squad',
        plan: 'team_pass',
        problemStatementTitle: 'An AI solution for traffic routing',
        solutionMedium: 'software',
        consents: requiredConsents,
        captainConsent: true,
        preferredProvider: 'razorpay',
        participants: [
          {
            name: captainUser.fullName,
            email: captainUser.email,
            phone: '9876543210',
            isCaptain: true,
            participantStatus: 'student',
            college: '', // missing
            graduationYear: 2026,
          },
        ],
      }),
    }, env);
    assert.equal(invalidStudentRes.status, 400);

    // 1.2: Validation failure when professional omits organization
    const invalidProRes = await app.request('/api/registrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamName: 'Invalid Squad Pro',
        plan: 'team_pass',
        problemStatementTitle: 'An AI solution for traffic routing',
        solutionMedium: 'software',
        consents: requiredConsents,
        captainConsent: true,
        preferredProvider: 'razorpay',
        participants: [
          {
            name: captainUser.fullName,
            email: captainUser.email,
            phone: '9876543210',
            isCaptain: true,
            participantStatus: 'professional',
            organization: '', // missing
            jobRole: 'Software Engineer',
          },
        ],
      }),
    }, env);
    assert.equal(invalidProRes.status, 400);

    // 1.3: Validation failure when duplicate emails exist in the same squad
    const dupRes = await app.request('/api/registrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamName: 'Duplicate Email Squad',
        plan: 'team_pass',
        problemStatementTitle: 'An AI solution for traffic routing',
        solutionMedium: 'software',
        consents: requiredConsents,
        captainConsent: true,
        preferredProvider: 'free_exemption',
        participants: [
          {
            name: captainUser.fullName,
            email: captainUser.email,
            phone: '9876543210',
            isCaptain: true,
            participantStatus: 'student',
            college: 'Chalapathi Institute of Technology',
            graduationYear: 2026,
          },
          {
            name: 'Imposter Same Email',
            email: captainUser.email, // duplicate
            phone: '9876543211',
            isCaptain: false,
            participantStatus: 'student',
            college: 'Chalapathi Institute of Technology',
            graduationYear: 2026,
          },
        ],
      }),
    }, env);
    assert.equal(dupRes.status, 400);

    // 1.4: Validation failure without captain explicit consent
    const noConsentRes = await app.request('/api/registrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamName: 'No Consent Squad',
        plan: 'team_pass',
        problemStatementTitle: 'An AI solution for traffic routing',
        solutionMedium: 'software',
        consents: requiredConsents,
        captainConsent: false, // missing consent
        preferredProvider: 'free_exemption',
        participants: [
          {
            name: captainUser.fullName,
            email: captainUser.email,
            phone: '9876543210',
            isCaptain: true,
            participantStatus: 'student',
            college: 'Chalapathi Institute of Technology',
            graduationYear: 2026,
          },
        ],
      }),
    }, env);
    assert.equal(noConsentRes.status, 400);

    // 1.5: Valid Mixed Squad Registration (Student Captain + Alumni + Professional + Independent)
    const validRegistrationRes = await app.request('/api/registrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamName: 'Vayu Innovators Suite',
        plan: 'team_pass',
        problemStatementTitle: 'Smart autonomous environmental monitoring UAV fleet',
        solutionMedium: 'hybrid',
        consents: requiredConsents,
        captainConsent: true,
        preferredProvider: 'razorpay',
        participants: [
          {
            name: captainUser.fullName,
            email: captainUser.email,
            phone: '9876543210',
            isCaptain: true,
            participantStatus: 'student',
            college: 'Chalapathi Institute of Technology',
            degree: 'B.Tech CSE',
            graduationYear: 2026,
          },
          {
            name: memberAlumni.fullName,
            email: memberAlumni.email,
            phone: '9876543211',
            isCaptain: false,
            participantStatus: 'alumni',
            college: 'Chalapathi Institute of Technology',
            degree: 'B.Tech ECE',
            graduationYear: 2018, // earlier year permitted
          },
          {
            name: memberProfessional.fullName,
            email: memberProfessional.email,
            phone: '9876543212',
            isCaptain: false,
            participantStatus: 'professional',
            organization: 'Robotics Innovations Corp',
            jobRole: 'Embedded Firmware Lead',
          },
          {
            name: memberIndependent.fullName,
            email: memberIndependent.email,
            phone: '9876543213',
            isCaptain: false,
            participantStatus: 'independent',
          },
        ],
      }),
    }, env);

    assert.ok([200, 201].includes(validRegistrationRes.status), await validRegistrationRes.clone().text());
    const regData = await validRegistrationRes.json();
    assert.ok(regData.teamId);
    teamId = regData.teamId;

    // Verify stored team and participants
    const team = mockStorage.teams.find((t) => t.id === teamId);
    assert.ok(team);
    assert.equal(team.team_name, 'Vayu Innovators Suite');
    assert.equal(team.solution_medium, 'hybrid');
    assert.equal(team.captain_email, captainUser.email);

    const parts = mockStorage.participants.filter((p) => p.team_id === teamId);
    assert.equal(parts.length, 4);

    const capP = parts.find((p) => p.email === captainUser.email);
    const alumniP = parts.find((p) => p.email === memberAlumni.email);
    const proP = parts.find((p) => p.email === memberProfessional.email);
    const indP = parts.find((p) => p.email === memberIndependent.email);

    captainPartId = capP.id;
    alumniPartId = alumniP.id;
    proPartId = proP.id;
    indPartId = indP.id;

    assert.equal(capP.participant_status, 'student');
    assert.equal(capP.graduation_year, 2026);
    assert.equal(alumniP.participant_status, 'alumni');
    assert.equal(alumniP.graduation_year, 2018);
    assert.equal(proP.participant_status, 'professional');
    assert.equal(proP.organization, 'Robotics Innovations Corp');
    assert.equal(proP.job_role, 'Embedded Firmware Lead');
    assert.equal(proP.graduation_year, null);
    assert.equal(indP.participant_status, 'independent');
    assert.equal(indP.college, '');
  });

  // -------------------------------------------------------------
  // FEATURE 2: SQUAD WORKSPACE VIEWS
  // -------------------------------------------------------------
  await t.test('2. Squad Workspace: Protected views (Overview, Team, Payment, Submission, My-Team)', async () => {
    // 2.1: Captain GET /api/squad/overview
    const overviewRes = await app.request('/api/squad/overview', {
      headers: authHeader(captainUser),
    }, env);
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.equal(overview.team.teamName, 'Vayu Innovators Suite');
    assert.equal(overview.team.captain.name, captainUser.fullName);
    assert.equal(overview.team.captain.isMe, true);

    // 2.2: Teammate GET /api/squad/team
    const teamRes = await app.request('/api/squad/team', {
      headers: authHeader(memberAlumni),
    }, env);
    assert.equal(teamRes.status, 200);
    const teamData = await teamRes.json();
    assert.equal(teamData.team.participants.length, 4);
    assert.equal(teamData.team.captain.isMe, false);

    const proMember = teamData.team.participants.find((p) => p.email === memberProfessional.email);
    assert.equal(proMember.participantStatus, 'professional');
    assert.equal(proMember.jobRole, 'Embedded Firmware Lead');

    // 2.3: GET /api/squad/payment
    const payRes = await app.request('/api/squad/payment', {
      headers: authHeader(captainUser),
    }, env);
    assert.equal(payRes.status, 200);
    const payData = await payRes.json();
    assert.equal(payData.team.payment, null);
    assert.equal(payData.team.originalPrice, 499);
    assert.equal(mockStorage.payments.some(payment => payment.team_id === teamId), false);
    assert.equal(payData.team.hasPaymentReceipt, false);
    const pendingReceipt = await app.request('/api/squad/receipt', { headers: authHeader(captainUser) }, env);
    assert.equal(pendingReceipt.status, 404);

    // 2.4: GET /api/squad/my-team
    const myTeamRes = await app.request('/api/squad/my-team', {
      headers: authHeader(memberProfessional),
    }, env);
    assert.equal(myTeamRes.status, 200);
    const myTeam = await myTeamRes.json();
    assert.equal(myTeam.team.teamName, 'Vayu Innovators Suite');
    assert.equal(myTeam.team.participants.length, 4);
  });

  // -------------------------------------------------------------
  // FEATURE 3: ROSTER MANAGEMENT & AUTHORIZATION
  // -------------------------------------------------------------
  await t.test('3. Roster Management: Captain vs Member permissions, editing, adding teammates', async () => {
    // 3.1: Captain edits professional teammate's role
    const editByCaptainRes = await app.request(`/api/squad/participants/${proPartId}`, {
      method: 'PATCH',
      headers: authHeader(captainUser),
      body: JSON.stringify({
        jobRole: 'Principal Systems Architect',
      }),
    }, env);
    assert.equal(editByCaptainRes.status, 200);
    const updatedPro = mockStorage.participants.find((p) => p.id === proPartId);
    assert.equal(updatedPro.job_role, 'Principal Systems Architect');

    // 3.2: Member edits their OWN details
    const editSelfRes = await app.request(`/api/squad/participants/${alumniPartId}`, {
      method: 'PATCH',
      headers: authHeader(memberAlumni),
      body: JSON.stringify({
        phone: '9988776655',
      }),
    }, env);
    assert.equal(editSelfRes.status, 200);
    const updatedAlumni = mockStorage.participants.find((p) => p.id === alumniPartId);
    assert.equal(updatedAlumni.phone, '9988776655');

    // 3.3: Member attempts to edit ANOTHER teammate -> 403 Forbidden
    const forbiddenEditRes = await app.request(`/api/squad/participants/${proPartId}`, {
      method: 'PATCH',
      headers: authHeader(memberAlumni), // alumni trying to edit professional
      body: JSON.stringify({
        name: 'Hacked Name',
      }),
    }, env);
    assert.equal(forbiddenEditRes.status, 403);

    // 3.4: Member attempts to add a new teammate -> 403 Forbidden
    const forbiddenAddRes = await app.request('/api/squad/participants', {
      method: 'POST',
      headers: authHeader(memberIndependent), // non-captain
      body: JSON.stringify({
        name: memberStudent.fullName,
        email: memberStudent.email,
        phone: '9876543299',
        participantStatus: 'student',
        college: 'Chalapathi Institute of Technology',
        degree: 'B.Tech IT',
        graduationYear: 2026,
      }),
    }, env);
    assert.equal(forbiddenAddRes.status, 403);

    // 3.5: Captain adds 5th teammate (up to max team size)
    const addByCaptainRes = await app.request('/api/squad/participants', {
      method: 'POST',
      headers: authHeader(captainUser),
      body: JSON.stringify({
        name: memberStudent.fullName,
        email: memberStudent.email,
        phone: '9876543299',
        participantStatus: 'student',
        college: 'Chalapathi Institute of Technology',
        degree: 'B.Tech IT',
        graduationYear: 2026,
      }),
    }, env);
    assert.equal(addByCaptainRes.status, 201);
    const addData = await addByCaptainRes.json();
    assert.ok(addData.participant.id);
    studentPartId = addData.participant.id;
    assert.equal(mockStorage.participants.filter((p) => p.team_id === teamId).length, 5);

    // 3.6: Captain attempts to add a 6th member (exceeding cap of 5) -> Rejected
    const exceedCapRes = await app.request('/api/squad/participants', {
      method: 'POST',
      headers: authHeader(captainUser),
      body: JSON.stringify({
        name: 'Extra Person',
        email: 'extra@vayuthon.test',
        phone: '9876543298',
        participantStatus: 'independent',
      }),
    }, env);
    assert.equal(exceedCapRes.status, 400);
  });

  // -------------------------------------------------------------
  // FEATURE 4: CHECK-IN PASS & ADMISSION CREDENTIAL
  // -------------------------------------------------------------
  await t.test('4. Check-in Pass: Gating on payment/confirmation and pass generation', async () => {
    // 4.1: The captain starts checkout explicitly; confirmed squad member gets a check-in pass.
    const checkout = await app.request('/api/squad/payment/retry', {
      method: 'POST', headers: { ...authHeader(captainUser), 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'razorpay' }),
    }, env);
    assert.equal(checkout.status, 201, await checkout.clone().text());
    const testPayment = mockStorage.payments.find((payment) => payment.team_id === teamId);
    if (testPayment) { testPayment.status = 'success'; testPayment.amount = 499; }
    const testTeam = mockStorage.teams.find((team) => team.id === teamId);
    if (testTeam) { testTeam.status = 'confirmed'; testTeam.amount_paid = 499; }
    const networkRes = await app.request('/api/content/network-config', {
      headers: authHeader(captainUser),
    }, env);
    assert.equal(networkRes.status, 200);
    const network = await networkRes.json();
    assert.ok(network.network.ssid);
    assert.ok(network.network.password);
    const passRes = await app.request('/api/squad/checkin-pass', {
      headers: authHeader(captainUser),
    }, env);
    assert.equal(passRes.status, 200, await passRes.clone().text());
    const passData = await passRes.json();
    assert.ok(passData.pass.token);
    assert.equal(passData.pass.name, captainUser.fullName);
    assert.equal(passData.pass.teamName, 'Vayu Innovators Suite');
    mockStorage.config.status = 'REGISTRATION_OPEN';

    // 4.2: User without team gets 404
    mockStorage.profiles.push({
      id: 'unaffiliated-user-1',
      email: 'lone.wolf@vayuthon.test',
      role: 'participant',
    });
    const noTeamPassRes = await app.request('/api/squad/checkin-pass', {
      headers: { Authorization: 'Bearer mock-jwt-unaffiliated-user-1' },
    }, env);
    assert.equal(noTeamPassRes.status, 404);
  });

  // -------------------------------------------------------------
  // FEATURE 5: PROJECT DELIVERABLES SUBMISSION & LIFECYCLE
  // -------------------------------------------------------------
  await t.test('5. Project Deliverables: Lifecycle gating, Captain and member submissions, isolation guard', async () => {
    // 5.1: Attempting submission before hacking sprint (while REGISTRATION_OPEN) is rejected
    const earlyRes = await app.request('/api/squad/submit-project', {
      method: 'POST',
      headers: authHeader(captainUser),
      body: JSON.stringify({
        teamId,
        title: 'Vayu-Autonomous UAV Fleet',
        summary: 'Decentralized mesh-networked autonomous drones for disaster and environmental telemetry',
        githubUrl: 'https://github.com/vayu-suite/fleet-os',
        demoVideoUrl: 'https://example.com/integration',
      }),
    }, env);
    assert.equal(earlyRes.status, 409);
    const earlyData = await earlyRes.json();
    assert.match(JSON.stringify(earlyData), /Deliverable submission has not opened yet|Validation failed/);

    // Confirm the test checkout so the paid-team pass is available.
    const storedPayment = mockStorage.payments.find((payment) => payment.team_id === teamId);
    await db.markPaymentSuccess({ orderId: storedPayment.order_id, capturedAmountSubunits: 49900, capturedCurrency: 'INR' });
    Object.assign(mockStorage.teams.find((team) => team.id === teamId), { status: 'confirmed', amount_paid: 499 });
    mockStorage.config.status = 'REGISTRATION_OPEN';
    const captainParticipant = mockStorage.participants.find((participant) => participant.team_id === teamId && participant.email === captainUser.email);
    captainParticipant.user_id = captainUser.id;
    // Transition event stage to DEVELOPMENT (hacking sprint active)
    mockStorage.config.status = 'DEVELOPMENT';

    const artifactCases = [
      { medium: 'software', valid: { sourceArchiveUrl: 'https://example.com/source.zip', liveDemoUrl: 'https://example.com/demo' }, missing: 'liveDemoUrl', error: /live demo or walkthrough/ },
      { medium: 'hardware', valid: { demoVideoUrl: 'https://example.com/video', evidenceUrl: 'https://example.com/cad' }, missing: 'evidenceUrl', error: /hardware build evidence/ },
      { medium: 'hybrid', valid: { sourceArchiveUrl: 'https://example.com/firmware.zip', demoVideoUrl: 'https://example.com/integration' }, missing: 'demoVideoUrl', error: /working together/ },
      { medium: 'deeptech_other', valid: { evidenceUrl: 'https://example.com/report', resultsSummary: 'The prototype improved the baseline in two trials.' }, missing: 'resultsSummary', error: /walkthrough video or a results summary/ },
    ];
    const submitArtifacts = (artifacts) => app.request('/api/squad/submit-project', {
      method: 'POST',
      headers: authHeader(captainUser),
      body: JSON.stringify({
        teamId,
        title: 'Autonomous UAV prototype',
        summary: 'A working drone prototype for environmental telemetry.',
        ...artifacts,
      }),
    }, env);
    const validHybridArtifacts = artifactCases.find(({ medium }) => medium === 'hybrid').valid;
    const earlier = new Date(Date.now() - 120_000).toISOString();
    const past = new Date(Date.now() - 60_000).toISOString();
    const future = new Date(Date.now() + 60_000).toISOString();
    const later = new Date(Date.now() + 120_000).toISOString();
    for (const [start, end, message] of [
      [null, null, /schedule a start and end time/],
      [past, null, /schedule a start and end time/],
      [future, later, /has not opened yet/],
      [earlier, past, /deadline has passed/],
    ]) {
      mockStorage.config.submission_open_at = start;
      mockStorage.config.submission_deadline = end;
      const response = await submitArtifacts(validHybridArtifacts);
      assert.equal(response.status, 409);
      assert.match((await response.json()).error, message);
    }
    mockStorage.config.submission_open_at = past;
    mockStorage.config.submission_deadline = later;

    const submissionTeam = mockStorage.teams.find((team) => team.id === teamId);
    const originalMedium = submissionTeam.solution_medium;
    try {
      for (const { medium, valid, missing, error } of artifactCases) {
        submissionTeam.solution_medium = medium;
        const rejected = await submitArtifacts({ ...valid, [missing]: '', solutionMedium: 'software' });
        assert.equal(rejected.status, 400);
        assert.match((await rejected.json()).error, error);

        const accepted = await submitArtifacts(valid);
        assert.equal(accepted.status, 200, await accepted.clone().text());
        const { submission } = await accepted.json();
        assert.equal(submission.github_url, '');
        assert.equal(submission.source_archive_url, valid.sourceArchiveUrl || null);
        assert.equal(submission.evidence_url, valid.evidenceUrl || null);
        assert.equal(submission.results_summary, valid.resultsSummary || null);

        const workspace = await app.request('/api/squad/submission', { headers: authHeader(captainUser) }, env);
        assert.equal(workspace.status, 200);
        assert.deepEqual((await workspace.json()).team.submission, submission);
      }
      const invalid = await submitArtifacts({ evidenceUrl: 'ftp://example.com/report', resultsSummary: 'Test results' });
      assert.equal(invalid.status, 400);
      assert.equal((await invalid.json()).details[0].field, 'evidenceUrl');
    } finally {
      submissionTeam.solution_medium = originalMedium;
    }

    // 5.2: Captain submits project deliverables
    const subRes = await app.request('/api/squad/submit-project', {
      method: 'POST',
      headers: authHeader(captainUser),
      body: JSON.stringify({
        teamId,
        title: 'Vayu-Autonomous UAV Fleet',
        summary: 'Decentralized mesh-networked autonomous drones for disaster and environmental telemetry',
        githubUrl: 'https://github.com/vayu-suite/fleet-os',
        demoVideoUrl: 'https://youtube.com/watch?v=vayuthon-demo',
        liveDemoUrl: 'https://vayu-fleet.com',
      }),
    }, env);
    assert.equal(subRes.status, 200, await subRes.clone().text());
    const subData = await subRes.json();
    assert.ok(subData.submission);

    // 5.3: Teammate can update deliverables
    const subUpdateRes = await app.request('/api/squad/submit-project', {
      method: 'POST',
      headers: authHeader(memberAlumni),
      body: JSON.stringify({
        teamId,
        title: 'Vayu-Autonomous UAV Fleet v2',
        summary: 'Updated documentation and field test metrics for telemetry',
        demoVideoUrl: 'https://youtube.com/watch?v=vayuthon-demo',
        githubUrl: 'https://github.com/vayu-suite/fleet-os',
      }),
    }, env);
    assert.equal(subUpdateRes.status, 200);

    // 5.4: Foreign squad user cannot submit deliverables for this squad
    const foreignTeamId = crypto.randomUUID();
    mockStorage.profiles.push({
      id: 'foreign-captain',
      email: 'foreign@other.test',
      role: 'captain',
    });
    mockStorage.teams.push({
      id: foreignTeamId,
      team_name: 'Foreign Team',
      captain_user_id: 'foreign-captain',
      captain_email: 'foreign@other.test',
      status: 'confirmed',
    });
    const foreignSubRes = await app.request('/api/squad/submit-project', {
      method: 'POST',
      headers: { Authorization: 'Bearer mock-jwt-foreign-captain', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamId, // trying to overwrite Vayu Innovators Suite
        title: 'Malicious Overwrite',
        summary: 'Attacking other team with unauthorized payload',
        githubUrl: 'https://github.com/hacker/exploit',
      }),
    }, env);
    assert.equal(foreignSubRes.status, 403);
  });

  // -------------------------------------------------------------
  // FEATURE 6: PRESENTATION RANKING & SECRET BALLOT
  // -------------------------------------------------------------
  await t.test('6. Presentation Ranking: Active presentation, self-vote guard, secret voting', async () => {
    // 6.1: Setup active presentation via admin endpoint
    const presentingSquad = mockStorage.teams.find((t) => t.id === teamId);
    presentingSquad.table_number = 'A-01';

    const adminConfigRes = await app.request(
      '/api/admin/presentation/config',
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.ADMIN_API_TOKEN}`,
        },
        body: JSON.stringify({
          enabled: true,
          presentingTeamId: teamId,
          config: {
            mode: 'single',
            scaleMin: 1,
            scaleMax: 10,
            allowFeedback: true,
            criteria: [
              { key: 'innovation', label: 'Innovation', max: 10 },
              { key: 'execution', label: 'Execution', max: 10 },
            ],
          },
        }),
      },
      env
    );
    assert.equal(adminConfigRes.status, 200, await adminConfigRes.clone().text());

    // 6.2: Participant attempts to rank their OWN team -> Rejected with 403
    const selfVoteRes = await app.request('/api/squad/presentation/rank', {
      method: 'POST',
      headers: authHeader(memberStudent),
      body: JSON.stringify({
        scores: { innovation: 10, execution: 10 },
        feedback: 'We are awesome',
      }),
    }, env);
    assert.equal(selfVoteRes.status, 403);
    const selfVoteData = await selfVoteRes.json();
    assert.match(selfVoteData.error, /cannot rank your own squad/);

    // 6.3: Foreign team member votes for the active team -> Accepted
    const foreignVoteRes = await app.request('/api/squad/presentation/rank', {
      method: 'POST',
      headers: { Authorization: 'Bearer mock-jwt-foreign-captain', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scores: { innovation: 9, execution: 8 },
        feedback: 'Excellent autonomous mesh demonstration',
      }),
    }, env);
    assert.equal(foreignVoteRes.status, 200);
  });

  // -------------------------------------------------------------
  // FEATURE 7: HELPDESK TICKETS, REDEMPTIONS, CREDENTIALS & RECEIPTS
  // -------------------------------------------------------------
  await t.test('7. Squad Support & Logistics: Helpdesk tickets, redemptions, credentials, institutional receipt', async () => {
    // 7.1: Create help ticket (during DEVELOPMENT stage)
    const ticketRes = await app.request('/api/squad/tickets', {
      method: 'POST',
      headers: authHeader(captainUser),
      body: JSON.stringify({
        title: 'Need 12V 5A Bench Power Supply',
        description: 'Drone ESC calibration requires steady 12V DC input at table A-01',
        domain: 'hardware',
        urgency: 'high',
        tableNumber: 'A-01',
      }),
    }, env);
    assert.equal(ticketRes.status, 201, await ticketRes.clone().text());
    const ticketData = await ticketRes.json();
    assert.ok(ticketData.ticket.id);

    // 7.2: List tickets
    const listTicketsRes = await app.request('/api/squad/tickets', {
      headers: authHeader(memberProfessional),
    }, env);
    assert.equal(listTicketsRes.status, 200);
    const tickets = await listTicketsRes.json();
    assert.ok(tickets.tickets.length >= 1);

    // 7.3: Redemptions
    const redempRes = await app.request('/api/squad/redemptions', {
      headers: authHeader(memberProfessional),
    }, env);
    assert.equal(redempRes.status, 200);

    // 7.4: Credentials
    const credRes = await app.request('/api/squad/credentials', {
      headers: authHeader(memberProfessional),
    }, env);
    assert.equal(credRes.status, 200);

    // 7.5: Official Reimbursement Receipt
    const receiptRes = await app.request('/api/squad/receipt', {
      headers: authHeader(memberStudent),
    }, env);
    assert.equal(receiptRes.status, 200);
    const receiptData = await receiptRes.json();
    assert.ok(receiptData.receipt.receiptNumber);
    assert.equal(receiptData.receipt.invoiceNumber, `INV-${receiptData.receipt.payment.orderId}`);
    assert.equal(receiptData.receipt.payment.amount, 499);
    assert.equal(receiptData.receipt.payment.status, 'success');
    assert.deepEqual(receiptData.receipts, [receiptData.receipt]);
    assert.equal(receiptRes.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(receiptData.receipt.teamName, 'Vayu Innovators Suite');
    assert.equal(receiptData.receipt.captainName, captainUser.fullName);
    assert.ok(receiptData.receipt.issuer.organization);
  });

  // -------------------------------------------------------------
  // FEATURE 8: SPOC ROSTER ELIGIBILITY & AFFILIATION ISOLATION
  // -------------------------------------------------------------
  await t.test('8. SPOC Roster Isolation: Students/Alumni included with consent, Professionals/Independents excluded', async () => {
    grantFixtureConsent(mockStorage);
    const allMembers = mockStorage.participants.filter((p) => p.team_id === teamId);

    // Set confirmation and adult status
    for (const m of allMembers) {
      m.confirmation_status = 'confirmed';
      m.age_category = 'adult';
      m.edition_slug = '2026';
    }

    const targetCollegeId = mockStorage.colleges[0].id;
    const student = allMembers.find((p) => p.email === captainUser.email);
    const alumni = allMembers.find((p) => p.email === memberAlumni.email);
    const pro = allMembers.find((p) => p.email === memberProfessional.email);
    const ind = allMembers.find((p) => p.email === memberIndependent.email);

    student.college_id = targetCollegeId;
    alumni.college_id = targetCollegeId;
    pro.college_id = targetCollegeId; // even if accidentally tagged
    ind.college_id = targetCollegeId;

    const eligible = await db.collegeEligibleParticipants(allMembers, '2026');
    const eligibleEmails = eligible.map((p) => p.email);

    // Verified: Student and Alumni are included
    assert.ok(eligibleEmails.includes(student.email), 'Student must be eligible for college roster');
    assert.ok(eligibleEmails.includes(alumni.email), 'Alumni must be eligible for college roster');

    // Verified: Professional and Independent are strictly excluded
    assert.equal(eligibleEmails.includes(pro.email), false, 'Professional must NEVER appear on college SPOC roster');
    assert.equal(eligibleEmails.includes(ind.email), false, 'Independent builder must NEVER appear on college SPOC roster');
  });
});

// -------------------------------------------------------------
// POSTGRESQL INTEGRATION: CAPTAIN ACTIONS, CODES, HANDOVER & TRANSFERS
// -------------------------------------------------------------
test('COMPLETE SQL LIFECYCLE: Join Codes, Requests, Handover, Transfer, and Guards', (t) => {
  const database = `vayuthon_full_suite_${process.pid}`;
  try {
    execFileSync('createdb', ['-h', '/tmp', database], { stdio: 'pipe' });
  } catch {
    t.skip('Local PostgreSQL unavailable');
    return;
  }

  const run = (sql) =>
    execFileSync('psql', ['-h', '/tmp', '-d', database, '-v', 'ON_ERROR_STOP=1', '-qAt'], {
      input: sql,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim();

  try {
    // 1. Initialize schema and migrations
    run(`
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (
        id uuid PRIMARY KEY,
        email text,
        email_confirmed_at timestamptz,
        raw_user_meta_data jsonb DEFAULT '{}',
        raw_app_meta_data jsonb DEFAULT '{}',
        created_at timestamptz DEFAULT now()
      );
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;
      CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'::text$$;
    `);

    for (const f of readdirSync(new URL('../../supabase/migrations/', import.meta.url)).sort()) {
      run(readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8'));
    }

    run(`
      GRANT USAGE ON SCHEMA public TO service_role;
      GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
      UPDATE public.event_config SET
        status = 'REGISTRATION_OPEN',
        registration_open_at = now() - interval '1 day',
        registration_close_at = now() + interval '1 day',
        min_team_size = 1,
        max_team_size = 4,
        fee_unit = 'per_team',
        spot_registration_enabled = true
      WHERE edition_slug = '2026';
    `);

    const captain1 = crypto.randomUUID();
    const captain2 = crypto.randomUUID();
    const member1 = crypto.randomUUID();
    const applicant1 = crypto.randomUUID();

    run(`
      INSERT INTO auth.users (id, email) VALUES
        ('${captain1}', 'cap1@sqlsuite.test'),
        ('${captain2}', 'cap2@sqlsuite.test'),
        ('${member1}', 'mem1@sqlsuite.test'),
        ('${applicant1}', 'app1@sqlsuite.test');

      UPDATE public.profiles SET role = 'captain' WHERE id IN ('${captain1}', '${captain2}');
      UPDATE public.profiles SET role = 'participant' WHERE id IN ('${member1}', '${applicant1}');
    `);

    // Create Team 1 with captain1 and member1
    const p1 = [
      { name: 'Captain One', email: 'cap1@sqlsuite.test', phone: '9876543210', college: 'Tech University', degree: 'BTech', graduation_year: 2026, is_captain: true, participant_status: 'student' },
      { name: 'Member One', email: 'mem1@sqlsuite.test', phone: '9876543211', college: 'Tech University', degree: 'BTech', graduation_year: 2026, is_captain: false, participant_status: 'student' },
    ];
    const team1Res = JSON.parse(run(`SELECT public.create_team_with_participants('2026', 'Team One Alpha', 'Aero System', 'software', 'Captain One', 'cap1@sqlsuite.test', '9876543210', true, '${JSON.stringify(p1)}'::jsonb, 0, null, 'free_exemption', 'team_pass', 0, 0);`));
    const team1Id = team1Res.team_id;

    // Create Team 2 with captain2
    const p2 = [
      { name: 'Captain Two', email: 'cap2@sqlsuite.test', phone: '9876543220', college: 'Other Institute', degree: 'BTech', graduation_year: 2026, is_captain: true, participant_status: 'student' },
    ];
    const team2Res = JSON.parse(run(`SELECT public.create_team_with_participants('2026', 'Team Two Beta', 'Bio Sensor', 'hardware', 'Captain Two', 'cap2@sqlsuite.test', '9876543220', true, '${JSON.stringify(p2)}'::jsonb, 0, null, 'free_exemption', 'team_pass', 0, 0);`));
    const team2Id = team2Res.team_id;

    // Link user IDs to participants
    run(`
      UPDATE public.participants SET user_id = '${captain1}' WHERE email = 'cap1@sqlsuite.test';
      UPDATE public.participants SET user_id = '${member1}', confirmation_status = 'confirmed', age_category = 'adult' WHERE email = 'mem1@sqlsuite.test';
      UPDATE public.participants SET user_id = '${captain2}' WHERE email = 'cap2@sqlsuite.test';
      UPDATE public.teams SET captain_user_id = '${captain1}' WHERE id = '${team1Id}';
      UPDATE public.teams SET captain_user_id = '${captain2}' WHERE id = '${team2Id}';
    `);

    const callJoin = (actor, action, payload = {}) =>
      JSON.parse(run(`SET ROLE service_role; SELECT public.team_join_command('${actor}', '2026', '${action}', '${JSON.stringify(payload).replaceAll("'", "''")}');`));

    const callManage = (actor, action, payload = {}) =>
      JSON.parse(run(`SET ROLE service_role; SELECT public.team_manage_command('${actor}', '2026', '${action}', '${JSON.stringify(payload).replaceAll("'", "''")}');`));

    // 1. JOIN CODE ROTATE & PREVIEW
    const code1 = callJoin(captain1, 'rotate', { teamId: team1Id }).code;
    assert.match(code1, /^[A-F0-9]{16}$/);

    const preview = callJoin(applicant1, 'preview', { code: code1 });
    assert.equal(preview.teamName, 'Team One Alpha');
    assert.equal(preview.captainName, 'Captain One');

    // 2. JOIN REQUEST & APPROVAL
    const reqRes = callJoin(applicant1, 'request', {
      code: code1,
      details: {
        name: 'Applicant Builder',
        phone: '9876543333',
        participantStatus: 'professional',
        organization: 'Apex Dynamics',
        jobRole: 'Robotics Engineer',
        college: '',
        degree: '',
      },
    });
    assert.ok(reqRes.requestId);

    // Captain reviews and approves request
    callJoin(captain1, 'approve', { requestId: reqRes.requestId });
    const appMember = JSON.parse(run(`SELECT json_build_object('status', participant_status, 'org', organization, 'role', job_role) FROM public.participants WHERE email = 'app1@sqlsuite.test';`));
    assert.equal(appMember.status, 'professional');
    assert.equal(appMember.org, 'Apex Dynamics');
    assert.equal(appMember.role, 'Robotics Engineer');

    // 3. EDIT TEAM METADATA
    callManage(captain1, 'edit_team', {
      teamId: team1Id,
      teamName: 'Team One Alpha Renamed',
      plan: 'team_pass',
      problemStatementTitle: 'Updated Problem Statement Title Long Enough',
      solutionMedium: 'hybrid',
    });
    const updatedTeam = JSON.parse(run(`SELECT json_build_object('name', team_name, 'medium', solution_medium) FROM public.teams WHERE id = '${team1Id}';`));
    assert.equal(updatedTeam.name, 'Team One Alpha Renamed');
    assert.equal(updatedTeam.medium, 'hybrid');

    // 4. CAPTAIN HANDOVER
    // Member 1 needs consent records for adult declaration to accept handover
    run(`
      INSERT INTO public.consent_events(subject_email, participant_id, user_id, edition_slug, purpose, granted, notice_version, method)
      SELECT 'mem1@sqlsuite.test', id, '${member1}', '2026', 'event_processing', true, 'test', 'self_web' FROM public.participants WHERE user_id = '${member1}';
      INSERT INTO public.consent_events(subject_email, participant_id, user_id, edition_slug, purpose, granted, notice_version, method)
      SELECT 'mem1@sqlsuite.test', id, '${member1}', '2026', 'age_18_declaration', true, 'test', 'self_web' FROM public.participants WHERE user_id = '${member1}';
    `);

    const member1PartId = run(`SELECT id FROM public.participants WHERE user_id = '${member1}';`);
    const handoverReq = callManage(captain1, 'handover', {
      teamId: team1Id,
      participantId: member1PartId,
    }).requestId;

    // Member 1 accepts handover
    callManage(member1, 'accept_change', { requestId: handoverReq });

    // Verify roles flipped
    const newCap = run(`SELECT captain_user_id::text FROM public.teams WHERE id = '${team1Id}';`);
    assert.equal(newCap, member1);
    const oldCapIsCaptain = run(`SELECT is_captain::text FROM public.participants WHERE user_id = '${captain1}';`);
    assert.equal(oldCapIsCaptain, 'false');
    const newCapIsCaptain = run(`SELECT is_captain::text FROM public.participants WHERE user_id = '${member1}';`);
    assert.equal(newCapIsCaptain, 'true');

    // 5. REMOVE MEMBER
    // New captain removes captain1 (now regular member)
    const oldCapPartId = run(`SELECT id FROM public.participants WHERE user_id = '${captain1}';`);
    callManage(member1, 'remove_member', {
      teamId: team1Id,
      participantId: oldCapPartId,
    });
    const removedCount = run(`SELECT count(*) FROM public.participants WHERE user_id = '${captain1}';`);
    assert.equal(removedCount, '0');

  } finally {
    execFileSync('dropdb', ['-h', '/tmp', database], { stdio: 'pipe' });
  }
});
