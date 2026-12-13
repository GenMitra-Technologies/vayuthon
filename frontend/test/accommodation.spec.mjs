import { expect, test } from '@playwright/test';
import { accommodationAcknowledgments, accommodationCheckInDate, accommodationReceipt } from '../../shared/accommodation.ts';

const origin = 'http://127.0.0.1:4321';

test('squad accommodation form and admin review show the same request status', async ({ page }) => {
  const captain = { id: 'captain', email: 'captain@example.test', fullName: 'Captain', role: 'captain', profileComplete: true };
  const admin = { ...captain, id: 'ops', role: 'super_admin', isSystemToken: true };
  const team = { id: 'stay-team', teamName: 'Outstation Squad', status: 'confirmed', participants: [], captain: { isMe: true } };
  const roster = [
    { id: 'roster-captain', name: 'Captain', isCaptain: true },
    { id: 'roster-traveller', name: 'Travelling teammate', isCaptain: false },
  ];
  let user = captain;
  let eligible = false;
  let firstAccommodationLoad = true;
  let request = null;
  let invalidAdminResponse = true;
  let submissions = 0;
  let remarkAttempts = 0;
  let accommodationEnabled = true;
  let receivedEmailsEnabled = true;
  const otherRequests = Array.from({ length: 11 }, (_, index) => ({
    team_id: `other-${index}`, origin: 'Vijayawada', places: 2, status: 'approved',
    teams: { team_name: `Campus Squad ${index + 1}`, public_id: `SQ-${index + 1}` },
    details: index === 0 || index === 1 || index === 10
      ? { members: [], contactName: 'Fixture', arrivalWindow: null, needs: null,
          boys: index === 0 ? 1 : index === 1 ? 2 : 0, girls: index === 0 ? 1 : 2 }
      : null,
  }));
  await page.addInitScript((captain) => {
    localStorage.setItem('vayuthon_token', 'test-token');
    if (!localStorage.getItem('vayuthon_user')) localStorage.setItem('vayuthon_user', JSON.stringify(captain));
  }, captain);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const reply = (data) => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (['/api/squad/overview', '/api/squad/team'].includes(url.pathname)) return reply({ team });
    if (url.pathname === '/api/squad/accommodation') {
      if (route.request().method() === 'GET' && firstAccommodationLoad) {
        firstAccommodationLoad = false;
        return route.fulfill({ status: 503, json: { success: false, error: 'Accommodation temporarily unavailable.' } });
      }
      if (route.request().method() === 'POST') {
        submissions += 1;
        expect(route.request().postDataJSON()).toEqual({
          origin: 'Hyderabad', memberIds: ['roster-traveller'], contactId: 'roster-traveller',
          arrivalWindow: 'after_18', needs: 'Step-free access',
          outstation: true, college: 'Test College', boys: 1, girls: 0, checkInDate: accommodationCheckInDate,
          hasMinors: true, guardianPermission: true, consentVersion: '2026-11-27',
          acknowledgments: { rules: true, availability: true, bringables: true, belongings: true, contact: true },
        });
        request = {
          team_id: team.id, origin: 'Hyderabad', places: 1, status: 'pending', teams: { team_name: team.teamName },
          details: { members: [roster[1]], contactName: roster[1].name, arrivalWindow: 'after_18', needs: 'Step-free access', boys: 1, girls: 0 },
        };
      }
      return reply({ eligible, teamName: team.teamName, roster, request });
    }
    if (url.pathname === '/api/admin/config') {
      if (route.request().method() === 'PATCH') {
        const settings = route.request().postDataJSON();
        expect(settings).toEqual({ accommodation_requests_enabled: false, accommodation_received_emails_enabled: false });
        accommodationEnabled = settings.accommodation_requests_enabled;
        receivedEmailsEnabled = settings.accommodation_received_emails_enabled;
      }
      return reply({ config: { accommodation_requests_enabled: accommodationEnabled, accommodation_requests_close_at: null, accommodation_received_emails_enabled: receivedEmailsEnabled } });
    }
    if (url.pathname === '/api/admin/accommodation') return reply({ requests: invalidAdminResponse ? {} : [request, ...otherRequests] });
    if (url.pathname === '/api/admin/accommodation/stay-team/remark') {
      expect(route.request().method()).toBe('PATCH');
      const { remark, expectedRevision } = route.request().postDataJSON();
      expect(expectedRevision).toBe(request.captain_remark_revision ?? 0);
      remarkAttempts += 1;
      if (remarkAttempts === 1) {
        return route.fulfill({ status: 503, json: { success: false, error: 'Remark service temporarily unavailable.' } });
      }
      request.captain_remark = remark;
      request.captain_remark_revision = expectedRevision + 1;
      return reply({ request });
    }
    if (url.pathname === '/api/admin/accommodation/stay-team') {
      const { status, expectedStatus } = route.request().postDataJSON();
      expect(expectedStatus).toBe(request.status);
      request.status = status;
      return reply({ request });
    }
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#accommodation');
  const squad = page.getByRole('region', { name: 'Accommodation' });
  await expect(squad.getByRole('alert')).toContainText('Accommodation temporarily unavailable.');
  await squad.getByRole('button', { name: 'Retry loading accommodation' }).click();
  await expect(squad).toContainText('Complete your squad payment');
  await expect(squad.getByRole('button', { name: 'Retry loading accommodation' })).toHaveCount(0);
  await expect(squad.getByRole('button', { name: 'Review and agree' })).toHaveCount(0);

  eligible = true;
  await page.reload();
  await expect(squad.getByLabel('Team name')).toHaveValue(team.teamName);
  const eligibility = squad.getByLabel('Is your team travelling from out of town?');
  await eligibility.selectOption('no');
  await expect(squad).toContainText('Accommodation is for outstation teams only.');
  await expect(squad.getByRole('button', { name: 'Review and agree' })).toHaveCount(0);
  await eligibility.selectOption('yes');
  await squad.getByLabel('College', { exact: true }).fill('Test College');
  const rosterGroup = squad.getByRole('group', { name: 'Members needing accommodation' });
  const city = squad.getByLabel('City travelling from');
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await city.boundingBox()).x).toBeGreaterThan((await rosterGroup.boundingBox()).x);
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileRoster = await rosterGroup.boundingBox();
  expect((await city.boundingBox()).y).toBeGreaterThan(mobileRoster.y + mobileRoster.height);
  expect(await squad.evaluate((panel) => panel.scrollWidth)).toBeLessThanOrEqual(await squad.evaluate((panel) => panel.clientWidth));
  await city.fill('Hyderabad');
  await squad.getByRole('checkbox', { name: 'Travelling teammate' }).check();
  await squad.getByLabel('Boys needing rest rooms').fill('1');
  await squad.getByLabel('Girls needing rest rooms').fill('0');
  await expect(squad.getByText('1 place requested')).toBeVisible();
  await expect(squad.getByLabel('On-site contact')).toHaveValue('roster-captain');
  await squad.getByLabel('On-site contact').selectOption('roster-traveller');
  const arrival = squad.getByLabel('Expected arrival time');
  await expect(arrival.locator('option')).toHaveText(['Select a time window', 'After 6 PM']);
  await arrival.selectOption('after_18');
  await squad.getByLabel('Accessibility or rooming needs').fill('Step-free access');
  const review = squad.getByRole('button', { name: 'Review and agree' });
  const dialog = page.getByRole('dialog', { name: 'Accommodation consent' });
  const firstConsent = dialog.getByRole('checkbox', { name: accommodationAcknowledgments.rules, exact: true });
  await expect(dialog).toBeHidden();
  await squad.getByLabel('Girls needing rest rooms').fill('1');
  await review.click();
  await expect(dialog).toBeHidden();
  await expect(squad.getByRole('alert')).toContainText('Room counts must add up');
  await expect(squad.getByRole('alert')).toContainText('Select the check-in date');
  await squad.getByLabel('Girls needing rest rooms').fill('0');
  const date = squad.getByLabel('Check-in date');
  await expect(date.locator('option')).toHaveText(['Select check-in date', accommodationCheckInDate]);
  await date.selectOption(accommodationCheckInDate);
  await review.click();
  await expect(dialog).toBeVisible();
  await firstConsent.check();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(review).toBeFocused();
  await expect(city).toHaveValue('Hyderabad');
  expect(submissions).toBe(0);

  await review.click();
  const submit = dialog.getByRole('button', { name: 'Request accommodation' });
  await dialog.getByLabel('Are any participants in this request under 18?').selectOption('yes');
  for (const label of Object.values(accommodationAcknowledgments)) {
    const acknowledgment = dialog.getByRole('checkbox', { name: label, exact: true });
    await expect(acknowledgment).not.toBeChecked();
    await expect(submit).toBeDisabled();
    await acknowledgment.check();
  }
  await expect(submit).toBeDisabled();
  expect(submissions).toBe(0);
  await dialog.getByRole('checkbox', { name: /a parent or legal guardian has given permission/ }).check();
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(squad).toContainText(accommodationReceipt);
  await expect(squad).toContainText('Awaiting review');
  await expect(squad.getByText('After 6 PM IST', { exact: true })).toBeVisible();
  const stay = squad.getByRole('heading', { name: 'Stay details' });
  const places = squad.getByRole('heading', { name: 'Requested places' });
  await expect(squad.getByRole('list', { name: 'Members needing accommodation' })).toContainText('Travelling teammate');
  expect((await places.boundingBox()).y).toBeGreaterThan((await stay.boundingBox()).y);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(async () => (await places.boundingBox()).x - (await stay.boundingBox()).x).toBeGreaterThan(0);

  expect(submissions).toBe(1);

  user = admin;
  await page.evaluate((admin) => localStorage.setItem('vayuthon_user', JSON.stringify(admin)), admin);
  await page.goto(origin + '/dashboard/#admin/accommodation');
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'Unable to load accommodation requests' })).toBeVisible();
  invalidAdminResponse = false;
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Refresh requests' }).click();
  const queue = page.getByRole('region', { name: 'Accommodation request queue' });
  const settingsButton = queue.getByRole('group', { name: 'Request queue actions' })
    .getByRole('button', { name: 'Accommodation request settings' });
  const settings = page.getByRole('dialog', { name: 'Accommodation request settings' });
  await expect(settings).toHaveCount(0);
  await settingsButton.click();
  const allowRequests = settings.getByRole('checkbox', { name: 'Allow accommodation requests' });
  const deadline = settings.getByLabel('Accommodation request deadline (IST)');
  const saveSettings = settings.getByRole('button', { name: 'Save settings' });
  await expect(allowRequests).toBeChecked();
  await expect(deadline).toBeVisible();
  await expect(saveSettings).toBeDisabled();
  await allowRequests.uncheck();
  await settings.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(settingsButton).toBeFocused();
  await settingsButton.click();
  await expect(allowRequests).toBeChecked();
  await allowRequests.uncheck();
  const receivedEmails = settings.getByRole('checkbox', { name: 'Request received', exact: true });
  await expect(receivedEmails).toBeChecked();
  await receivedEmails.uncheck();
  await saveSettings.click();
  await expect(settings.getByRole('status')).toHaveText('Settings saved.');
  await expect(receivedEmails).not.toBeChecked();
  await settings.getByRole('button', { name: 'Close', exact: true }).click();
  const table = queue.getByRole('table');
  const headcounts = queue.getByRole('region', { name: 'Accommodation headcount' });
  const count = (label) => headcounts.getByText(label, { exact: true }).locator('..').locator('dd');
  await expect(headcounts).toBeVisible();
  await expect(count('Boys')).toHaveText('2');
  await expect(count('Girls')).toHaveText('3');
  await expect(count('Places without a breakdown')).toHaveText('18');
  const { x, width } = await headcounts.boundingBox();
  expect(x + width).toBeLessThanOrEqual((await page.viewportSize()).width);
  await expect(table.getByText('1 boy · 0 girls', { exact: true })).toBeVisible();
  await expect(table.getByRole('row')).toHaveCount(11);
  await queue.getByRole('button', { name: 'Next' }).click();
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table.getByText('Campus Squad 11', { exact: true })).toBeVisible();
  await expect(table.getByText('0 boys · 2 girls', { exact: true })).toBeVisible();
  await expect(count('Girls')).toHaveText('3');
  await queue.getByLabel('Status').selectOption('approved');
  await expect(count('Boys')).toHaveText('1');
  await expect(count('Girls')).toHaveText('3');
  await queue.getByLabel('Search requests').fill('Campus Squad 2');
  await expect(table.getByText('Breakdown not recorded', { exact: true })).toBeVisible();
  await expect(count('Boys')).toHaveText('Not recorded');
  await expect(count('Places without a breakdown')).toHaveText('2');
  await queue.getByLabel('Status').selectOption('all');
  await queue.getByLabel('Search requests').fill('Hyderabad');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(count('Boys')).toHaveText('1');
  await expect(count('Girls')).toHaveText('0');
  await queue.getByLabel('Status').selectOption('approved');
  await expect(queue).toContainText('No requests match your filters.');
  await queue.getByLabel('Status').selectOption('pending');
  await table.getByRole('button', { name: `Review ${team.teamName}` }).click();
  const reviewDialog = page.getByRole('dialog', { name: team.teamName });
  await expect(reviewDialog.getByText('Step-free access')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 600 });
  await reviewDialog.getByRole('button', { name: 'Add remark' }).click();
  const remarkInput = reviewDialog.getByRole('textbox', { name: 'Enter a remark' });
  await expect(remarkInput).toBeFocused();
  const saveRemark = reviewDialog.getByRole('button', { name: 'Save remark' });
  await expect(saveRemark).toBeDisabled();
  await remarkInput.fill('Please use the west entrance.');
  await saveRemark.click();
  await expect(reviewDialog.getByRole('alert')).toContainText('Remark service temporarily unavailable.');
  await expect(remarkInput).toHaveValue('Please use the west entrance.');
  await saveRemark.click();
  await expect(reviewDialog.getByText('Remark saved.', { exact: true })).toBeVisible();
  await expect(reviewDialog.getByText('Awaiting review', { exact: true })).toBeVisible();
  await reviewDialog.getByRole('button', { name: 'Edit remark' }).click();
  const editRemark = reviewDialog.getByRole('textbox', { name: 'Edit remark text' });
  await expect(editRemark).toHaveValue('Please use the west entrance.');
  await editRemark.fill('Please use the west entrance after 6 PM.');
  await saveRemark.click();
  await expect(reviewDialog.getByText('Please use the west entrance after 6 PM.', { exact: true })).toBeVisible();
  expect(remarkAttempts).toBe(3);
  await reviewDialog.getByRole('button', { name: 'Put on hold' }).click();
  await expect(reviewDialog.getByText('On hold', { exact: true })).toBeVisible();
  await reviewDialog.getByRole('button', { name: 'Approve' }).click();
  await expect(reviewDialog.getByText('Approved', { exact: true })).toBeVisible();
  await reviewDialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(queue).toContainText('No requests match your filters.');
  await queue.getByLabel('Status').selectOption('approved');
  await expect(table.getByText('Approved', { exact: true })).toBeVisible();

  user = captain;
  await page.evaluate((captain) => localStorage.setItem('vayuthon_user', JSON.stringify(captain)), captain);
  await page.goto(origin + '/dashboard/#accommodation');
  request.details.arrivalWindow = '09_12';
  await page.reload();
  await expect(squad).toContainText('Approved');
  await expect(squad.getByRole('region', { name: 'Remark from organizers' })).toContainText('Please use the west entrance after 6 PM.');
  await expect(squad.getByText('9 AM to noon IST', { exact: true })).toBeVisible();
});


test('staff review a guest change without changing the current booking until confirmation', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const user = { id: 'stay-ops', email: 'ops@example.test', fullName: 'Stay Ops', role: 'super_admin', isSystemToken: true, profileComplete: true };
  const guest = { id: 'original-guest', name: 'Original guest' };
  let updates = 0;
  let reads = 0;
  let request = {
    team_id: 'change-team', origin: 'Hyderabad', places: 1, status: 'approved', request_revision: 2,
    teams: { team_name: 'Guest Change Squad' },
    details: { members: [guest], contactName: guest.name, college: 'Fixture College', boys: 1, girls: 0, arrivalWindow: 'after_18', needs: null },
    pending_guest_change: { memberNames: [guest.name, 'New guest'], consent: { boys: 1, girls: 1 } },
  };
  await page.addInitScript((user) => {
    localStorage.setItem('vayuthon_token', 'stay-test-token');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/admin/accommodation') {
      reads++;
      return reply({ requests: [request, {
        ...request, team_id: 'another-team', teams: { team_name: 'Other Approved Squad' }, pending_guest_change: null,
      }] });
    }
    if (url.pathname === '/api/admin/accommodation/change-team/manage') {
      updates++;
      expect(route.request().postDataJSON()).toEqual({ action: 'accept_guests', roomAvailabilityConfirmed: true, revision: 2 });
      request = { ...request, places: 2, request_revision: 3, pending_guest_change: null,
        details: { ...request.details, girls: 1, members: [guest, { id: 'new-guest', name: 'New guest' }] } };
      return reply({ request });
    }
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#admin/accommodation');
  const queue = page.getByRole('region', { name: 'Accommodation requests', exact: true });
  const row = queue.getByRole('row', { name: /Guest Change Squad/ });
  await expect(row.getByText('Approved', { exact: true })).toBeVisible();
  await expect(row.getByText('Guest change pending', { exact: true })).toBeVisible();
  await expect(queue.getByText('Other Approved Squad')).toBeVisible();
  const filter = page.getByRole('region', { name: 'Accommodation request queue' })
    .getByRole('combobox', { name: /^Status\b/ });
  const beforeFilter = reads;
  await expect(filter.locator('option[value="guest_changes"]')).toHaveText('Guest changes (1)');
  await filter.selectOption('guest_changes');
  await expect(row).toBeVisible();
  await expect(queue.getByText('Other Approved Squad')).toHaveCount(0);
  await expect(row.getByText('1 boy · 0 girls', { exact: true })).toBeVisible();
  expect(reads).toBe(beforeFilter);
  await row.getByRole('button', { name: 'Review Guest Change Squad' }).click();
  const dialog = page.getByRole('dialog', { name: 'Guest Change Squad' });
  await expect(dialog.getByText('1 place', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Approve guest change' }).click();
  const confirm = dialog.getByRole('button', { name: 'Approve guest change' });
  await expect(confirm).toBeDisabled();
  expect(updates).toBe(0);
  await dialog.getByRole('checkbox', { name: /I checked that rooms are available/ }).check();
  await confirm.click();
  await expect(dialog.getByText('2 places', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Accommodation request updated.')).toBeVisible();
  expect(updates).toBe(1);
  await dialog.getByRole('button', { name: 'Edit details' }).click();
  await expect(dialog.getByLabel('College', { exact: true })).toHaveValue('Fixture College');
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(filter.locator('option[value="guest_changes"]')).toHaveText('Guest changes (0)');
  await expect(page.getByText('No requests match your filters.')).toBeVisible();
  await filter.selectOption('all');
  await expect(row.getByText('1 boy · 1 girl', { exact: true })).toBeVisible();
  await expect(row.getByText('Guest change pending', { exact: true })).toHaveCount(0);
});
