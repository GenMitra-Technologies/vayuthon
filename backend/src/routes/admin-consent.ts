import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';

export const adminConsentRouter = new Hono<{ Bindings: Record<string, string> }>();

adminConsentRouter.get('/members', async c => {
  c.header('Cache-Control', 'no-store');
  const all = (await new DatabaseService(c.env).confirmations().list()).filter(m => m.edition === (c.env.EDITION_SLUG || '2026'));
  const filter = c.req.query('status');
  const validFilters = [
    'pending','confirmed','flagged','minors','under13','parent_form_pending',
    'minor_waiting','approved_call','approved_paper','refused_no_answer','under13_flagged'
  ];
  if (filter && !validFilters.includes(filter)) return c.json({error:'Invalid status filter'},400);
  const members = all.filter(m => {
    if (!filter) return true;
    if (filter === 'flagged') return m.sameDeviceAsCaptain;
    if (filter === 'minors') return m.ageCategory === 'minor';
    if (filter === 'under13' || filter === 'under13_flagged') return Boolean(m.under13FlaggedAt) || m.ageCategory === 'under_13';
    if (filter === 'parent_form_pending') return m.ageCategory === 'minor' && !m.guardianVerifiedInPersonAt;
    if (filter === 'minor_waiting') return m.ageCategory === 'minor' && !m.under13FlaggedAt && m.guardianApproval?.outcome !== 'agreed';
    if (filter === 'approved_call') return m.ageCategory === 'minor' && m.guardianApproval?.outcome === 'agreed' && m.guardianApproval?.method === 'call';
    if (filter === 'approved_paper') return m.ageCategory === 'minor' && m.guardianApproval?.outcome === 'agreed' && m.guardianApproval?.method === 'paper';
    if (filter === 'refused_no_answer') return m.ageCategory === 'minor' && (m.guardianApproval?.outcome === 'refused' || m.guardianApproval?.outcome === 'no_answer');
    return m.confirmationStatus === filter;
  });
  const pendingByTeam: Record<string, number> = {};
  for (const member of all) {
    pendingByTeam[member.teamId] = (pendingByTeam[member.teamId] ?? 0) + Number(member.confirmationStatus === 'pending');
  }
  const minorCounts = {
    minorWaiting: all.filter(m => m.ageCategory === 'minor' && !m.under13FlaggedAt && m.guardianApproval?.outcome !== 'agreed').length,
    approvedCall: all.filter(m => m.ageCategory === 'minor' && m.guardianApproval?.outcome === 'agreed' && m.guardianApproval?.method === 'call').length,
    approvedPaper: all.filter(m => m.ageCategory === 'minor' && m.guardianApproval?.outcome === 'agreed' && m.guardianApproval?.method === 'paper').length,
    refusedNoAnswer: all.filter(m => m.ageCategory === 'minor' && (m.guardianApproval?.outcome === 'refused' || m.guardianApproval?.outcome === 'no_answer')).length,
    under13Flagged: all.filter(m => Boolean(m.under13FlaggedAt) || m.ageCategory === 'under_13').length,
  };
  return c.json({
    success: true,
    members,
    pendingByTeam,
    minorReport: {
      minors: all.filter(m => m.ageCategory === 'minor').length,
      parentFormVerified: all.filter(m => m.ageCategory === 'minor' && m.guardianVerifiedInPersonAt).length,
      under13Flagged: all.filter(m => m.under13FlaggedAt).length,
    },
    minorCounts,
  });
});
adminConsentRouter.post('/members/:id/link', async c => {
  c.header('Cache-Control', 'no-store');
  const db = new DatabaseService(c.env), p = await db.confirmations().participant(c.req.param('id'));
  if (!p || p.edition_slug !== (c.env.EDITION_SLUG || '2026')) return c.json({error:'Member not found'},404);
  return c.json({success:true,link:await db.confirmations().createLink(p.id)});
});
