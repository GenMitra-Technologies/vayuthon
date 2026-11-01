import type {
  CollegeRecord,
  LeaderboardRow,
  LeaderboardConfigInput,
  CollegeDetailResponse,
  AwardCategoryRecord,
  AwardRecord,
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
  solution_medium?: string | null;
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
        logo_url: col.logo_consent ? col.logo_url || null : null,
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
   * Filters and sanitizes rankings according to public_display_mode.
   * In 'recognition' mode, public responses are strictly capped to Top 10,
   * negative/downward deltas are suppressed, and non-top-10 colleges are never exposed.
   */
  static filterPublicRankings(
    rows: LeaderboardRow[],
    config: LeaderboardConfigInput,
    isAdmin: boolean = false
  ): LeaderboardRow[] {
    if (isAdmin || config.publicDisplayMode === 'full_ranking') {
      return rows;
    }

    // In 'recognition' mode:
    // 1. Strictly cap results to top 10 colleges only.
    const top10 = rows.slice(0, 10);

    // 2. Format with positive recognition badges
    return top10.map((r, idx) => {
      let tierBadge = 'Top 10 Campus';
      if (idx === 0) tierBadge = 'Premier Leader';
      else if (idx <= 2) tierBadge = 'Spotlight Campus';
      else if (idx <= 5) tierBadge = 'Distinguished Campus';

      // Suppress negative drop arrows for positive recognition
      let sanitized24h = r.rank_change_24h;
      if (typeof sanitized24h === 'number' && sanitized24h < 0) {
        sanitized24h = null as any;
      }
      let sanitized7d = r.rank_change_7d;
      if (typeof sanitized7d === 'number' && sanitized7d < 0) {
        sanitized7d = null as any;
      }

      return {
        ...r,
        rank: config.showRankNumbersInTop10 ? r.rank : 0,
        tier_badge: tierBadge,
        rank_change_24h: sanitized24h,
        rank_change_7d: sanitized7d,
      };
    });
  }

  /**
   * Generates detailed statistics and breakdown for a single college.
   * In 'recognition' mode for non-admin viewers:
   * If a college is outside the top 10, exact rank, score comparisons, and point deficits
   * are never revealed. Instead, returns positive 'Partner College' recognition status.
   */
  static getCollegeDetails(params: {
    college: CollegeRecord;
    allColleges: CollegeRecord[];
    participants: RawParticipantEntry[];
    config: LeaderboardConfigInput;
    isAdmin?: boolean;
  }): CollegeDetailResponse {
    const { college, allColleges, participants, config, isAdmin = false } = params;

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

    const isTop10 = overallEntry ? overallEntry.rank <= 10 : false;
    const isRecognitionMode = config.publicDisplayMode === 'recognition' && !isAdmin;

    // Points to next rank in overall
    let pointsToNextRank = 0;
    let nextRankCollegeName: string | null = null;
    if (!isRecognitionMode && overallEntry && overallEntry.rank > 1) {
      const ahead = overallList[overallEntry.rank - 2];
      if (ahead) {
        pointsToNextRank = Math.max(0, Number((ahead.score - overallEntry.score + 1).toFixed(2)));
        nextRankCollegeName = ahead.college_name;
      }
    }

    if (isRecognitionMode && !isTop10) {
      // In recognition mode, never show ranks, comparison, or points deficit for colleges outside top 10
      return {
        college,
        rank_overall: null,
        rank_size: null,
        rank_per_capita: null,
        rank_rising: null,
        total_score: overallEntry?.score ?? 0,
        verified_participants: overallEntry?.verified_participants ?? 0,
        idea_submissions: overallEntry?.idea_submissions ?? 0,
        confirmed_attendances: overallEntry?.confirmed_attendances ?? 0,
        per_capita: overallEntry?.per_capita ?? null,
        points_to_next_rank: 0,
        next_rank_college_name: null,
        theme_breakdown: themeCounts,
        recognition_status: 'Partner College',
      };
    }

    return {
      college,
      rank_overall: isRecognitionMode && !config.showRankNumbersInTop10 ? null : (overallEntry?.rank ?? null),
      rank_size: isRecognitionMode ? null : (sizeEntry?.rank ?? null),
      rank_per_capita: isRecognitionMode ? null : (perCapitaEntry?.rank ?? null),
      rank_rising: isRecognitionMode ? null : (risingEntry?.rank ?? null),
      total_score: overallEntry?.score ?? 0,
      verified_participants: overallEntry?.verified_participants ?? 0,
      idea_submissions: overallEntry?.idea_submissions ?? 0,
      confirmed_attendances: overallEntry?.confirmed_attendances ?? 0,
      per_capita: overallEntry?.per_capita ?? null,
      points_to_next_rank: pointsToNextRank,
      next_rank_college_name: nextRankCollegeName,
      theme_breakdown: themeCounts,
      recognition_status: isTop10 ? 'Top 10 Campus' : 'Partner College',
    };
  }

  /**
   * Computes the current leading colleges across auto-calculated award categories.
   */
  static calculateAutoAwards(params: {
    colleges: CollegeRecord[];
    participants: RawParticipantEntry[];
    config: LeaderboardConfigInput;
    snapshots7d?: LeaderboardRow[];
  }): Array<{
    categoryId: string;
    categoryName: string;
    description: string;
    leadingCollegeId: string | null;
    leadingCollegeName: string | null;
    metricValue: number | string | null;
  }> {
    const { colleges, participants, config, snapshots7d = [] } = params;
    const approvedColleges = colleges.filter((c) => c.status === 'approved');

    const overallRankings = this.computeRankings({
      colleges: approvedColleges,
      participants,
      config,
      scope: 'overall',
    });

    const smallRankings = this.computeRankings({
      colleges: approvedColleges,
      participants,
      config,
      scope: 'small',
    });

    const perCapitaRankings = this.computeRankings({
      colleges: approvedColleges,
      participants,
      config,
      scope: 'per_capita',
    });

    const risingRankings = this.computeRankings({
      colleges: approvedColleges,
      participants,
      config,
      scope: 'rising',
      snapshots7d,
    });

    // 1. Best Small College
    const topSmall = smallRankings[0] || null;

    // 2. Highest Per Capita
    const topPerCapita = perCapitaRankings[0] || null;

    // 3. Most Improved
    const topRising = risingRankings[0] || null;

    // 4. Early Bird College (reached highest verified with earliest timestamp)
    const topEarly = overallRankings[0] || null;

    // 5. Most Hardware / Hybrid Teams
    const hardwareCounts = new Map<string, number>();
    for (const p of participants) {
      if (p.verification_status === 'verified' && p.college_id) {
        if (p.solution_medium === 'hardware' || p.solution_medium === 'hybrid') {
          hardwareCounts.set(p.college_id, (hardwareCounts.get(p.college_id) || 0) + 1);
        }
      }
    }
    let topHardwareId: string | null = null;
    let maxHardwareCount = 0;
    for (const [colId, count] of hardwareCounts.entries()) {
      if (count > maxHardwareCount) {
        maxHardwareCount = count;
        topHardwareId = colId;
      }
    }
    const topHardwareCol = topHardwareId ? colleges.find((c) => c.id === topHardwareId) : null;

    // 6. Most Diverse Participation (number of unique themes covered)
    const collegeThemesMap = new Map<string, Set<string>>();
    for (const p of participants) {
      if (p.verification_status === 'verified' && p.college_id) {
        if (!collegeThemesMap.has(p.college_id)) {
          collegeThemesMap.set(p.college_id, new Set());
        }
        collegeThemesMap.get(p.college_id)!.add(p.theme || 'Open Innovation');
      }
    }
    let topDiverseId: string | null = null;
    let maxThemesCount = 0;
    for (const [colId, themeSet] of collegeThemesMap.entries()) {
      if (themeSet.size > maxThemesCount) {
        maxThemesCount = themeSet.size;
        topDiverseId = colId;
      }
    }
    const topDiverseCol = topDiverseId ? colleges.find((c) => c.id === topDiverseId) : null;

    const results = [
      {
        categoryId: 'best-small-college',
        categoryName: 'Best Small College',
        description: 'Highest verified participation among colleges with under 2,000 students.',
        leadingCollegeId: topSmall ? topSmall.college_id : null,
        leadingCollegeName: topSmall ? topSmall.college_name : null,
        metricValue: topSmall ? `${topSmall.verified_participants} verified builders` : null,
      },
      {
        categoryId: 'highest-per-capita',
        categoryName: 'Highest Participation per 100 Students',
        description: 'Highest builder ratio relative to total campus enrollment.',
        leadingCollegeId: topPerCapita ? topPerCapita.college_id : null,
        leadingCollegeName: topPerCapita ? topPerCapita.college_name : null,
        metricValue: topPerCapita && topPerCapita.per_capita ? `${topPerCapita.per_capita.toFixed(2)} per 100 students` : null,
      },
      {
        categoryId: 'most-improved',
        categoryName: 'Most Improved Campus',
        description: 'Largest verified participant gain over the past 7 days.',
        leadingCollegeId: topRising ? topRising.college_id : null,
        leadingCollegeName: topRising ? topRising.college_name : null,
        metricValue: topRising ? `${topRising.verified_participants} builders` : null,
      },
      {
        categoryId: 'early-bird',
        categoryName: 'Early Bird Campus Champion',
        description: 'Fastest institutional squad mobilization and registration pace.',
        leadingCollegeId: topEarly ? topEarly.college_id : null,
        leadingCollegeName: topEarly ? topEarly.college_name : null,
        metricValue: topEarly ? `${topEarly.verified_participants} builders registered` : null,
      },
      {
        categoryId: 'most-hardware-teams',
        categoryName: 'Hardware & Robotics Vanguard',
        description: 'Most hardware, robotics, and cyber-physical hybrid builder squads.',
        leadingCollegeId: topHardwareCol ? topHardwareCol.id : null,
        leadingCollegeName: topHardwareCol ? topHardwareCol.name : null,
        metricValue: maxHardwareCount > 0 ? `${maxHardwareCount} hardware builders` : null,
      },
      {
        categoryId: 'most-diverse-participation',
        categoryName: 'Most Diverse Innovation Participation',
        description: 'Active builder squads spanning the highest number of distinct challenge themes.',
        leadingCollegeId: topDiverseCol ? topDiverseCol.id : null,
        leadingCollegeName: topDiverseCol ? topDiverseCol.name : null,
        metricValue: maxThemesCount > 0 ? `${maxThemesCount} distinct themes` : null,
      },
    ];

    // Theme Champions for all 10 themes
    const HACKATHON_THEMES = [
      'Agriculture & Rural Development',
      'Disaster Management',
      'MedTech / BioTech / HealthTech',
      'Robotics & Drones',
      'Autonomous Systems & Automation',
      'Blockchain & Cybersecurity',
      'Renewable & Sustainable Energy',
      'Circular Economy & Waste-to-Wealth',
      'Assistive Technology & Independent Living',
      'Self Innovation',
    ];

    for (const theme of HACKATHON_THEMES) {
      const themeRankings = this.computeRankings({
        colleges: approvedColleges,
        participants,
        config,
        scope: 'theme',
        themeSlug: theme,
      });
      const topTheme = themeRankings[0] || null;
      results.push({
        categoryId: `theme-${theme.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        categoryName: `Theme Champion: ${theme}`,
        description: `Top performing institution in the ${theme} track.`,
        leadingCollegeId: topTheme && topTheme.verified_participants > 0 ? topTheme.college_id : null,
        leadingCollegeName: topTheme && topTheme.verified_participants > 0 ? topTheme.college_name : null,
        metricValue: topTheme && topTheme.verified_participants > 0 ? `${topTheme.verified_participants} builders` : null,
      });
    }

    return results;
  }

  /**
   * Coverage Matrix: guarantees every partner college wins something
   * by partitioning colleges into those with at least one award or category lead
   * versus those with zero recognition so far.
   */
  static calculateAwardsCoverage(params: {
    colleges: CollegeRecord[];
    awards: AwardRecord[];
    autoLeads: Array<{ categoryId: string; leadingCollegeId: string | null }>;
  }): {
    coveredColleges: Array<{ college: CollegeRecord; reasons: string[] }>;
    uncoveredColleges: CollegeRecord[];
    totalCount: number;
    coveredCount: number;
    uncoveredCount: number;
    coveragePercent: number;
  } {
    const { colleges, awards, autoLeads } = params;
    const approvedColleges = colleges.filter((c) => c.status === 'approved');

    const collegeReasonsMap = new Map<string, string[]>();

    // Check confirmed awards
    for (const a of awards) {
      if (!collegeReasonsMap.has(a.college_id)) {
        collegeReasonsMap.set(a.college_id, []);
      }
      collegeReasonsMap.get(a.college_id)!.push(`Award: ${a.category_name || a.category_id}`);
    }

    // Check auto category leads
    for (const lead of autoLeads) {
      if (lead.leadingCollegeId) {
        if (!collegeReasonsMap.has(lead.leadingCollegeId)) {
          collegeReasonsMap.set(lead.leadingCollegeId, []);
        }
        collegeReasonsMap.get(lead.leadingCollegeId)!.push(`Currently Leading: ${lead.categoryId}`);
      }
    }

    const coveredColleges: Array<{ college: CollegeRecord; reasons: string[] }> = [];
    const uncoveredColleges: CollegeRecord[] = [];

    for (const col of approvedColleges) {
      if (collegeReasonsMap.has(col.id)) {
        coveredColleges.push({
          college: col,
          reasons: collegeReasonsMap.get(col.id)!,
        });
      } else {
        uncoveredColleges.push(col);
      }
    }

    const totalCount = approvedColleges.length;
    const coveredCount = coveredColleges.length;
    const uncoveredCount = uncoveredColleges.length;
    const coveragePercent = totalCount > 0 ? Math.round((coveredCount / totalCount) * 100) : 100;

    return {
      coveredColleges,
      uncoveredColleges,
      totalCount,
      coveredCount,
      uncoveredCount,
      coveragePercent,
    };
  }
}
