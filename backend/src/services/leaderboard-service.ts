import type {
  CollegeRecord,
  LeaderboardRow,
  LeaderboardConfigInput,
  CollegeDetailResponse,
} from '../types/index.ts';

/**
 * Normalizes a college name for duplicate detection and fuzzy matching:
 * - Lowercase
 * - Strips punctuation and symbols (dots, commas, hyphens, brackets, ampersands)
 * - Normalizes whitespace
 */
export function normalizeCollegeName(name: string): string {
  if (!name) return '';
  return name
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=\-_`~()'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Common disposable / burner email provider domains to reject or flag.
 */
export const DISPOSABLE_EMAIL_DOMAINS = new Set([
  '10minutemail.com',
  '10minutemail.net',
  'guerrillamail.com',
  'guerrillamail.net',
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  'throwawaymail.com',
  'fakeinbox.com',
  'yopmail.com',
  'sharklasers.com',
  'trashmail.com',
  'dispostable.com',
  'generator.email',
  'burnermail.io',
  'getairmail.com',
  'mytemp.email',
  'dropmail.me',
  'mohmal.com',
  'inboxkitten.com',
  'emailondeck.com',
  'crazymailing.com',
  'maildrop.cc',
  'tmpmail.net',
  'tmpmail.org',
]);

export function isDisposableEmail(email: string): boolean {
  if (!email || !email.includes('@')) return false;
  const domain = email.split('@')[1].toLowerCase().trim();
  return DISPOSABLE_EMAIL_DOMAINS.has(domain);
}

export function isCollegeDomain(email: string): boolean {
  if (!email || !email.includes('@')) return false;
  const domain = email.split('@')[1].toLowerCase().trim();
  return (
    domain.endsWith('.edu') ||
    domain.endsWith('.ac.in') ||
    domain.endsWith('.edu.in') ||
    domain.endsWith('.org.in')
  );
}

export interface RawParticipantEntry {
  id: string;
  college_id?: string | null;
  college?: string;
  verification_status: 'unverified' | 'verified' | 'revoked';
  verified_at?: string | null;
  created_at: string;
  theme?: string | null;
  referral_code?: string | null;
  idea_submitted?: boolean;
  idea_submitted_at?: string | null;
  attendance_confirmed?: boolean;
  ip_address?: string | null;
  email?: string;
  name?: string;
}

export interface RawSnapshotEntry {
  snapshot_date: string;
  scope: string;
  ranked_rows: LeaderboardRow[];
}

export class LeaderboardEngine {
  /**
   * Computes rankings for a specific scope based on active colleges,
   * verified participants, and leaderboard config weights.
   */
  static computeRankings(params: {
    colleges: CollegeRecord[];
    participants: RawParticipantEntry[];
    config: LeaderboardConfigInput;
    scope: 'overall' | 'large' | 'small' | 'per_capita' | 'rising' | string;
    themeSlug?: string;
    snapshots24h?: LeaderboardRow[];
    snapshots7d?: LeaderboardRow[];
  }): LeaderboardRow[] {
    const {
      colleges,
      participants,
      config,
      scope,
      themeSlug,
      snapshots24h = [],
      snapshots7d = [],
    } = params;

    // Filter to approved colleges only
    const approvedColleges = colleges.filter((c) => c.status === 'approved');
    const collegeMap = new Map<string, CollegeRecord>();
    for (const c of approvedColleges) {
      collegeMap.set(c.id, c);
    }

    // Maps to aggregate college figures
    interface CollegeStats {
      college: CollegeRecord;
      verifiedParticipants: number;
      ideaSubmissions: number;
      confirmedAttendances: number;
      lastPointAt: string | null;
      allPointTimestamps: number[];
    }

    const statsMap = new Map<string, CollegeStats>();
    for (const col of approvedColleges) {
      statsMap.set(col.id, {
        college: col,
        verifiedParticipants: 0,
        ideaSubmissions: 0,
        confirmedAttendances: 0,
        lastPointAt: null,
        allPointTimestamps: [],
      });
    }

    // Only count participants with verification_status = 'verified'
    // Exclude 'unverified' and 'revoked'
    for (const p of participants) {
      if (p.verification_status !== 'verified') continue;
      if (!p.college_id || !statsMap.has(p.college_id)) continue;

      // Filter by theme if scope is theme-based
      if (scope.startsWith('theme:') || themeSlug) {
        const requiredTheme = themeSlug || scope.replace('theme:', '');
        const pTheme = (p.theme || 'Open Innovation').toLowerCase();
        if (pTheme !== requiredTheme.toLowerCase()) {
          continue;
        }
      }

      const stats = statsMap.get(p.college_id)!;
      stats.verifiedParticipants += 1;

      const pointTime = new Date(p.verified_at || p.created_at).getTime();
      stats.allPointTimestamps.push(pointTime);

      if (p.idea_submitted) {
        stats.ideaSubmissions += 1;
        if (p.idea_submitted_at) {
          stats.allPointTimestamps.push(new Date(p.idea_submitted_at).getTime());
        }
      }

      if (p.attendance_confirmed) {
        stats.confirmedAttendances += 1;
      }

      if (stats.allPointTimestamps.length > 0) {
        const maxTs = Math.max(...stats.allPointTimestamps);
        stats.lastPointAt = new Date(maxTs).toISOString();
      }
    }

    // Build raw leaderboard entries
    const rows: LeaderboardRow[] = [];
    const minVerified = config.minVerifiedToAppear || 1;
    const threshold = config.sizeThreshold || 2000;

    for (const stats of statsMap.values()) {
      // Must meet minimum verified participants to appear
      if (stats.verifiedParticipants < minVerified) continue;

      const col = stats.college;
      const strength = col.student_strength ?? null;
      const sizeCategory =
        strength !== null && strength >= threshold ? 'large' : 'small';

      // Scope filter checks
      if (scope === 'large' && sizeCategory !== 'large') continue;
      if (scope === 'small' && sizeCategory !== 'small') continue;
      if (scope === 'per_capita' && (strength === null || strength <= 0)) continue;

      const score = Number(
        (
          stats.verifiedParticipants * config.pointsPerVerifiedParticipant +
          stats.ideaSubmissions * config.pointsPerIdeaSubmission +
          stats.confirmedAttendances * config.pointsPerAttendanceConfirmation
        ).toFixed(2)
      );

      let perCapita: number | null = null;
      if (strength !== null && strength > 0) {
        perCapita = Number(((stats.verifiedParticipants * 100) / strength).toFixed(3));
      }

      rows.push({
        rank: 0,
        college_id: col.id,
        college_name: col.name,
        city: col.city || null,
        state: col.state || null,
        logo_url: col.logo_url || null,
        student_strength: strength,
        size_category: sizeCategory,
        verified_participants: stats.verifiedParticipants,
        idea_submissions: stats.ideaSubmissions,
        confirmed_attendances: stats.confirmedAttendances,
        score,
        per_capita: perCapita,
        last_point_at: stats.lastPointAt,
      });
    }

    // Sort order
    if (scope === 'per_capita') {
      rows.sort((a, b) => {
        const diff = (b.per_capita || 0) - (a.per_capita || 0);
        if (diff !== 0) return diff;
        // Tie-break: earliest timestamp
        const timeA = a.last_point_at ? new Date(a.last_point_at).getTime() : Infinity;
        const timeB = b.last_point_at ? new Date(b.last_point_at).getTime() : Infinity;
        if (timeA !== timeB) return timeA - timeB;
        return a.college_name.localeCompare(b.college_name);
      });
    } else if (scope === 'rising') {
      // Rising scope: biggest score gain or rank improvement vs 7d snapshot
      const pastMap7d = new Map<string, number>();
      for (const p of snapshots7d) {
        pastMap7d.set(p.college_id, p.score);
      }
      rows.sort((a, b) => {
        const pastScoreA = pastMap7d.get(a.college_id) ?? 0;
        const pastScoreB = pastMap7d.get(b.college_id) ?? 0;
        const gainA = a.score - pastScoreA;
        const gainB = b.score - pastScoreB;
        if (gainB !== gainA) return gainB - gainA;
        return b.score - a.score;
      });
    } else {
      // Standard ranking by score descending with tie-break
      rows.sort((a, b) => {
        if (b.score !== a.score) {
          return b.score - a.score;
        }
        // Tie-breaker: earliest timestamp of the registration that achieved that score
        const timeA = a.last_point_at ? new Date(a.last_point_at).getTime() : Infinity;
        const timeB = b.last_point_at ? new Date(b.last_point_at).getTime() : Infinity;
        if (timeA !== timeB) {
          return timeA - timeB;
        }
        return a.college_name.localeCompare(b.college_name);
      });
    }

    // Assign final 1-based ranks and compute rank delta against snapshots
    const prevMap24h = new Map<string, number>();
    for (const r of snapshots24h) {
      prevMap24h.set(r.college_id, r.rank);
    }
    const prevMap7d = new Map<string, number>();
    for (const r of snapshots7d) {
      prevMap7d.set(r.college_id, r.rank);
    }

    return rows.map((row, idx) => {
      const currentRank = idx + 1;
      let rankChange24h: number | 'new' = 'new';
      if (prevMap24h.has(row.college_id)) {
        rankChange24h = prevMap24h.get(row.college_id)! - currentRank;
      }
      let rankChange7d: number | 'new' = 'new';
      if (prevMap7d.has(row.college_id)) {
        rankChange7d = prevMap7d.get(row.college_id)! - currentRank;
      }

      return {
        ...row,
        rank: currentRank,
        rank_change_24h: rankChange24h,
        rank_change_7d: rankChange7d,
      };
    });
  }

  /**
   * Generates detailed statistics and breakdown for a single college.
   */
  static getCollegeDetails(params: {
    college: CollegeRecord;
    allColleges: CollegeRecord[];
    participants: RawParticipantEntry[];
    config: LeaderboardConfigInput;
  }): CollegeDetailResponse {
    const { college, allColleges, participants, config } = params;

    const overallList = this.computeRankings({
      colleges: allColleges,
      participants,
      config,
      scope: 'overall',
    });

    const sizeScope = college.size_category === 'large' ? 'large' : 'small';
    const sizeList = this.computeRankings({
      colleges: allColleges,
      participants,
      config,
      scope: sizeScope,
    });

    const perCapitaList = this.computeRankings({
      colleges: allColleges,
      participants,
      config,
      scope: 'per_capita',
    });

    const risingList = this.computeRankings({
      colleges: allColleges,
      participants,
      config,
      scope: 'rising',
    });

    const overallEntry = overallList.find((r) => r.college_id === college.id);
    const sizeEntry = sizeList.find((r) => r.college_id === college.id);
    const perCapitaEntry = perCapitaList.find((r) => r.college_id === college.id);
    const risingEntry = risingList.find((r) => r.college_id === college.id);

    // Compute theme breakdown
    const themeCounts: Record<string, number> = {};
    for (const p of participants) {
      if (p.college_id === college.id && p.verification_status === 'verified') {
        const t = p.theme || 'Open Innovation';
        themeCounts[t] = (themeCounts[t] || 0) + 1;
      }
    }

    // Points to next rank in overall
    let pointsToNextRank = 0;
    let nextRankCollegeName: string | null = null;
    if (overallEntry && overallEntry.rank > 1) {
      const ahead = overallList[overallEntry.rank - 2];
      if (ahead) {
        pointsToNextRank = Math.max(0, Number((ahead.score - overallEntry.score + 1).toFixed(2)));
        nextRankCollegeName = ahead.college_name;
      }
    }

    return {
      college,
      rank_overall: overallEntry?.rank ?? null,
      rank_size: sizeEntry?.rank ?? null,
      rank_per_capita: perCapitaEntry?.rank ?? null,
      rank_rising: risingEntry?.rank ?? null,
      total_score: overallEntry?.score ?? 0,
      verified_participants: overallEntry?.verified_participants ?? 0,
      idea_submissions: overallEntry?.idea_submissions ?? 0,
      confirmed_attendances: overallEntry?.confirmed_attendances ?? 0,
      per_capita: overallEntry?.per_capita ?? null,
      points_to_next_rank: pointsToNextRank,
      next_rank_college_name: nextRankCollegeName,
      theme_breakdown: themeCounts,
    };
  }
}
