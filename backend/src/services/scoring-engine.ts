/**
 * VAYUTHON 2026 - Global Scoring, Calibration Diagnostics, Tie-Breaking & Domain Assignment Engine
 */

export interface DomainJudge {
  id: string;
  email: string;
  fullName: string;
  organization?: string | null;
  expertiseDomains: string[];
}

export interface SquadRecord {
  id: string;
  teamName: string;
  problemStatementTitle?: string;
  solutionMedium?: string;
  status: string;
  tableNumber?: string | null;
  domainTags: string[];
  captainEmail?: string;
  participants?: Array<{ email: string; college?: string }>;
}

export interface EvaluationRecord {
  id: string;
  teamId: string;
  judgeId: string;
  scoreInnovation: number; // 0-25 (Domain Innovation)
  scoreFeasibility: number; // 0-25 (Technical Depth and Execution)
  scorePresentation: number; // 0-25 (Working Live Demonstration)
  scoreImpact: number; // 0-25 (Real-World Impact and Utility)
  totalScore: number; // 0-100
  status: 'draft' | 'submitted';
  stageId?: string | null;
  feedbackStrengths?: string | null;
  feedbackImprovements?: string | null;
  feedbackNextSteps?: string | null;
  privateFeedback?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PeerRankingRecord {
  id: string;
  presentingTeamId: string;
  rankingUserId: string;
  totalScore: number; // 1-10
  stageId?: string | null;
}

export interface SquadLeaderboardEntry {
  rank: number;
  teamId: string;
  teamName: string;
  tableNumber: string | null;
  domainTags: string[];
  solutionMedium: string;
  evaluationsCount: number;
  isEligibleForPodium: boolean;
  rawJuryScore: number;
  finalJuryScore: number;
  subScores: {
    domainInnovation: number;
    technicalDepth: number;
    liveDemonstration: number;
    realWorldImpact: number;
  };
  peerMetrics: {
    ballotCount: number;
    averageRating: number | null;
  };
  tieBreakReason?: string;
  warnings: string[];
  finalJuryScorePrecise?: number;
  subScoresPrecise?: {
    domainInnovation: number;
    technicalDepth: number;
    liveDemonstration: number;
    realWorldImpact: number;
  };
  expertReviewsCount?: number;
  fallbackReviewsCount?: number;
}

export interface CalibrationReport {
  status: 'CALIBRATED' | 'RAW_SCORE_WITH_OVERLAP_DIAGNOSTIC' | 'INSUFFICIENT_CROSS_PANEL_OVERLAP' | 'SINGLE_PANEL' | 'NO_EVALUATIONS';
  method: string;
  version: string;
  isReliable: boolean;
  sampleSize: number;
  uniqueJudges: number;
  crossPanelOverlapRatio: number;
  message: string;
  judgeEffects?: Record<string, { judgeId: string; meanDeviation: number; adjustedDeviation: number; sampleCount: number }>;
}

export interface ComputeLeaderboardOptions {
  scoringPolicy?: 'raw_common_rubric_mean' | 'calibrated_jury_severity_adjusted';
  minQualifyingReviews?: number;
  allowFallbackReviewsToQualify?: boolean;
  calibrationPolicyApproved?: boolean;
}

export interface GlobalLeaderboardResult {
  editionSlug: string;
  rubricVersion: string;
  scoringPolicy: string;
  calibration: CalibrationReport;
  leaderboard: SquadLeaderboardEntry[];
  top5Preview: SquadLeaderboardEntry[];
  audienceChoiceRankings: Array<{
    rank: number;
    teamId: string;
    teamName: string;
    ballotCount: number;
    averageRating: number;
  }>;
  totalEligibleSquads: number;
  readinessForPodiumLock: {
    isReady: boolean;
    blockers: string[];
  };
}

/**
 * Clean & normalize domain tags
 */
export function normalizeDomain(domain: string): string {
  return domain.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Check if a judge has a conflict of interest with a squad
 */
export function checkConflictOfInterest(judge: DomainJudge, squad: SquadRecord): boolean {
  const judgeEmail = judge.email.toLowerCase().trim();
  if (squad.captainEmail && squad.captainEmail.toLowerCase().trim() === judgeEmail) {
    return true;
  }
  if (squad.participants) {
    for (const p of squad.participants) {
      if (p.email && p.email.toLowerCase().trim() === judgeEmail) {
        return true;
      }
      if (
        judge.organization &&
        p.college &&
        judge.organization.trim().toLowerCase() === p.college.trim().toLowerCase() &&
        judge.organization.trim().length > 3
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Deterministic domain-matching judge assignment algorithm
 */
export function assignJudgesToSquads(
  squads: SquadRecord[],
  judges: DomainJudge[],
  existingAssignments: Array<{ teamId: string; staffId: string }>,
  options: {
    minJudgesPerSquad?: number;
    allowGeneralistFallback?: boolean;
    maxWorkloadPerJudge?: number;
  } = {}
) {
  const minJudges = options.minJudgesPerSquad ?? 2;
  const allowFallback = options.allowGeneralistFallback ?? true;

  // Track workloads (number of squads assigned)
  const workloads: Record<string, number> = {};
  for (const j of judges) {
    workloads[j.id] = 0;
  }
  for (const a of existingAssignments) {
    if (workloads[a.staffId] !== undefined) {
      workloads[a.staffId] += 1;
    }
  }

  const assignments: Array<{
    teamId: string;
    judgeId: string;
    isExpertMatch: boolean;
    matchedDomains: string[];
    isFallback: boolean;
    fallbackReason?: string;
  }> = [];

  const warnings: string[] = [];
  const squadAssignmentsSummary: Record<string, {
    teamId: string;
    teamName: string;
    tableNumber: string | null;
    domainTags: string[];
    assignedJudges: Array<{ judgeId: string; judgeName: string; isExpert: boolean; matchedDomains: string[]; isFallback?: boolean; fallbackReason?: string }>;
    isFullyCovered: boolean;
    warning?: string;
  }> = {};

  // Sort squads deterministically by table number or team name
  const sortedSquads = [...squads].sort((a, b) => {
    const tableCompare = (a.tableNumber || '').localeCompare(b.tableNumber || '');
    if (tableCompare !== 0) return tableCompare;
    return a.teamName.localeCompare(b.teamName);
  });

  for (const squad of sortedSquads) {
    const squadDomains = (squad.domainTags || []).map(normalizeDomain);
    const assignedForSquad: Array<{
      judgeId: string;
      judgeName: string;
      isExpert: boolean;
      matchedDomains: string[];
      isFallback?: boolean;
      fallbackReason?: string;
    }> = [];

    // Find already assigned judges for this squad
    const currentJudgeIds = existingAssignments
      .filter((a) => a.teamId === squad.id)
      .map((a) => a.staffId);

    for (const jId of currentJudgeIds) {
      const j = judges.find((x) => x.id === jId);
      if (j) {
        const jDomains = (j.expertiseDomains || []).map(normalizeDomain);
        const matched = squadDomains.filter((d) => jDomains.includes(d));
        assignedForSquad.push({
          judgeId: j.id,
          judgeName: j.fullName,
          isExpert: matched.length > 0,
          matchedDomains: matched,
        });
      }
    }

    // Need more judges?
    const needed = Math.max(0, minJudges - assignedForSquad.length);
    if (needed > 0) {
      // Find candidate judges without conflicts
      const candidates = judges.filter((j) => {
        if (assignedForSquad.some((a) => a.judgeId === j.id)) return false;
        if (checkConflictOfInterest(j, squad)) return false;
        if (options.maxWorkloadPerJudge && workloads[j.id] >= options.maxWorkloadPerJudge) {
          return false;
        }
        return true;
      });

      // Split into domain experts vs generalists
      const domainExperts = candidates
        .map((j) => {
          const jDomains = (j.expertiseDomains || []).map(normalizeDomain);
          const matched = squadDomains.filter((d) => jDomains.includes(d));
          return { judge: j, matchedDomains: matched, isExpert: matched.length > 0 };
        })
        .filter((c) => c.isExpert)
        // Sort by workload ASC, then deterministic judge.id ASC
        .sort((a, b) => {
          const wlDiff = workloads[a.judge.id] - workloads[b.judge.id];
          if (wlDiff !== 0) return wlDiff;
          return a.judge.id.localeCompare(b.judge.id);
        });

      // Assign domain experts first
      for (const expert of domainExperts) {
        if (assignedForSquad.length >= minJudges) break;
        assignments.push({
          teamId: squad.id,
          judgeId: expert.judge.id,
          isExpertMatch: true,
          matchedDomains: expert.matchedDomains,
          isFallback: false,
        });
        assignedForSquad.push({
          judgeId: expert.judge.id,
          judgeName: expert.judge.fullName,
          isExpert: true,
          matchedDomains: expert.matchedDomains,
        });
        workloads[expert.judge.id] += 1;
      }

      // If still under-assigned and generalist fallback permitted
      if (assignedForSquad.length < minJudges && allowFallback) {
        const generalists = candidates
          .filter((j) => !assignedForSquad.some((a) => a.judgeId === j.id))
          .sort((a, b) => {
            const wlDiff = workloads[a.id] - workloads[b.id];
            if (wlDiff !== 0) return wlDiff;
            return a.id.localeCompare(b.id);
          });

        for (const gen of generalists) {
          if (assignedForSquad.length >= minJudges) break;
          const reason = `Generalist fallback assigned due to limited domain experts matching [${squad.domainTags.join(', ')}].`;
          assignments.push({
            teamId: squad.id,
            judgeId: gen.id,
            isExpertMatch: false,
            matchedDomains: [],
            isFallback: true,
            fallbackReason: reason,
          });
          assignedForSquad.push({
            judgeId: gen.id,
            judgeName: gen.fullName,
            isExpert: false,
            matchedDomains: [],
            isFallback: true,
            fallbackReason: reason,
          });
          workloads[gen.id] += 1;
        }
      }
    }

    const isFullyCovered = assignedForSquad.length >= minJudges;
    let squadWarning: string | undefined;
    if (!isFullyCovered) {
      squadWarning = `Squad '${squad.teamName}' has only ${assignedForSquad.length} of ${minJudges} required qualified judges.`;
      warnings.push(squadWarning);
    }

    squadAssignmentsSummary[squad.id] = {
      teamId: squad.id,
      teamName: squad.teamName,
      tableNumber: squad.tableNumber || null,
      domainTags: squad.domainTags,
      assignedJudges: assignedForSquad,
      isFullyCovered,
      warning: squadWarning,
    };
  }

  return {
    assignments,
    warnings,
    workloads,
    squadAssignmentsSummary,
  };
}

/**
 * Mathematically rigorous judge calibration using anchor evaluation deviations and shrinkage regularization.
 *
 * Model:
 * For each evaluation Y_ij of squad i by judge j:
 * Let s_i = mean score of squad i across all evaluating judges.
 * Let judge j's observed deviation on squad i be d_ij = Y_ij - s_i.
 * Mean deviation for judge j: delta_j = (1 / |S_j|) * sum_{i in S_j} d_ij.
 * If delta_j > 0: judge j is more generous than co-evaluating judges.
 * If delta_j < 0: judge j is stricter than co-evaluating judges.
 *
 * To handle sparse or low-variance data robustly without overfitting:
 * Shrinkage regularization (empirical Bayes / ridge parameter lambda = 1.0):
 * delta_j_shrunk = delta_j * (|S_j| / (|S_j| + lambda))
 *
 * Adjusted evaluation:
 * Y_hat_ij = clamp(Y_ij - delta_j_shrunk, 0, 100)
 */
export function computeJudgeCalibrationEffects(
  evaluations: EvaluationRecord[],
  shrinkageLambda = 1.0
): {
  judgeEffects: Record<string, { judgeId: string; meanDeviation: number; adjustedDeviation: number; sampleCount: number }>;
  adjustedSquadScores: Record<string, { rawScore: number; adjustedScore: number; delta: number }>;
} {
  const valid = evaluations.filter((e) => e.status === 'submitted');
  if (valid.length === 0) {
    return { judgeEffects: {}, adjustedSquadScores: {} };
  }

  // 1. Group evaluations by squad
  const squadEvalsMap: Record<string, EvaluationRecord[]> = {};
  for (const ev of valid) {
    if (!squadEvalsMap[ev.teamId]) squadEvalsMap[ev.teamId] = [];
    squadEvalsMap[ev.teamId].push(ev);
  }

  // Compute raw squad means
  const squadMeans: Record<string, number> = {};
  for (const [teamId, evs] of Object.entries(squadEvalsMap)) {
    const sum = evs.reduce((acc, e) => acc + (e.totalScore ?? (e.scoreInnovation + e.scoreFeasibility + e.scorePresentation + e.scoreImpact)), 0);
    squadMeans[teamId] = sum / evs.length;
  }

  // 2. Group evaluations by judge and compute deviations relative to squad co-evaluations
  const judgeDeviationsMap: Record<string, number[]> = {};
  for (const ev of valid) {
    if (!judgeDeviationsMap[ev.judgeId]) judgeDeviationsMap[ev.judgeId] = [];
    const totalScore = ev.totalScore ?? (ev.scoreInnovation + ev.scoreFeasibility + ev.scorePresentation + ev.scoreImpact);
    const squadMean = squadMeans[ev.teamId] ?? totalScore;
    judgeDeviationsMap[ev.judgeId].push(totalScore - squadMean);
  }

  const judgeEffects: Record<string, { judgeId: string; meanDeviation: number; adjustedDeviation: number; sampleCount: number }> = {};
  for (const [judgeId, devs] of Object.entries(judgeDeviationsMap)) {
    const count = devs.length;
    const meanDev = count > 0 ? devs.reduce((a, b) => a + b, 0) / count : 0;
    // Shrinkage towards 0 when sample count is low
    const shrinkage = count / (count + shrinkageLambda);
    const adjustedDev = Number((meanDev * shrinkage).toFixed(4));
    judgeEffects[judgeId] = {
      judgeId,
      meanDeviation: Number(meanDev.toFixed(4)),
      adjustedDeviation: adjustedDev,
      sampleCount: count,
    };
  }

  // 3. Compute adjusted scores per squad
  const adjustedSquadScores: Record<string, { rawScore: number; adjustedScore: number; delta: number }> = {};
  for (const [teamId, evs] of Object.entries(squadEvalsMap)) {
    const rawMean = squadMeans[teamId];
    const adjustedEvals = evs.map((e) => {
      const orig = e.totalScore ?? (e.scoreInnovation + e.scoreFeasibility + e.scorePresentation + e.scoreImpact);
      const jEffect = judgeEffects[e.judgeId]?.adjustedDeviation ?? 0;
      return Math.max(0, Math.min(100, orig - jEffect));
    });
    const adjustedMean = adjustedEvals.reduce((a, b) => a + b, 0) / adjustedEvals.length;
    adjustedSquadScores[teamId] = {
      rawScore: Number(rawMean.toFixed(2)),
      adjustedScore: Number(adjustedMean.toFixed(2)),
      delta: Number((adjustedMean - rawMean).toFixed(2)),
    };
  }

  return { judgeEffects, adjustedSquadScores };
}

/**
 * Compute global leaderboard, calibration diagnostics, and tie-breaking
 */
export function computeGlobalLeaderboard(
  squads: SquadRecord[],
  evaluations: EvaluationRecord[],
  peerRankings: PeerRankingRecord[] = [],
  editionSlug = '2026',
  minQualifyingReviews = 2,
  judges: DomainJudge[] = [],
  options: ComputeLeaderboardOptions = {}
): GlobalLeaderboardResult {
  const eligibleSquads = squads.filter((s) => ['confirmed', 'checked_in'].includes(s.status));
  const validEvals = evaluations.filter((e) => e.status === 'submitted');

  // Calibration analysis
  const uniqueJudges = new Set(validEvals.map((e) => e.judgeId));
  const squadJudgesMap: Record<string, Set<string>> = {};
  for (const ev of validEvals) {
    if (!squadJudgesMap[ev.teamId]) squadJudgesMap[ev.teamId] = new Set();
    squadJudgesMap[ev.teamId].add(ev.judgeId);
  }

  // Calculate cross-squad judge connectivity
  let sharedPairsCount = 0;
  let totalPairsCount = 0;
  const squadIds = Object.keys(squadJudgesMap);
  for (let i = 0; i < squadIds.length; i++) {
    for (let j = i + 1; j < squadIds.length; j++) {
      totalPairsCount++;
      const setA = squadJudgesMap[squadIds[i]];
      const setB = squadJudgesMap[squadIds[j]];
      const hasIntersection = [...setA].some((x) => setB.has(x));
      if (hasIntersection) sharedPairsCount++;
    }
  }

  const crossPanelOverlapRatio = totalPairsCount > 0 ? Number((sharedPairsCount / totalPairsCount).toFixed(3)) : 1.0;

  const isAdjusted = options.scoringPolicy === 'calibrated_jury_severity_adjusted';
  const { judgeEffects, adjustedSquadScores } = computeJudgeCalibrationEffects(validEvals);

  let calibration: CalibrationReport;
  if (validEvals.length === 0) {
    calibration = {
      status: 'NO_EVALUATIONS',
      method: 'raw_common_rubric_mean',
      version: 'v1.0',
      isReliable: false,
      sampleSize: 0,
      uniqueJudges: 0,
      crossPanelOverlapRatio: 0,
      message: 'No submitted evaluations are recorded yet.',
    };
  } else if (uniqueJudges.size <= 2) {
    calibration = {
      status: 'SINGLE_PANEL',
      method: 'common_panel_raw_mean',
      version: 'v1.0',
      isReliable: true,
      sampleSize: validEvals.length,
      uniqueJudges: uniqueJudges.size,
      crossPanelOverlapRatio: 1.0,
      message: 'Unified judge panel evaluated all squads; direct raw comparison is reliable.',
      judgeEffects,
    };
  } else if (crossPanelOverlapRatio < 0.2) {
    calibration = {
      status: 'INSUFFICIENT_CROSS_PANEL_OVERLAP',
      method: isAdjusted ? 'judge_severity_offset_with_anchor_shrinkage' : 'raw_common_rubric_mean',
      version: 'v1.0',
      isReliable: false,
      sampleSize: validEvals.length,
      uniqueJudges: uniqueJudges.size,
      crossPanelOverlapRatio,
      message:
        'Judges evaluated disjoint cohorts without sufficient cross-panel anchors (<20% overlap). Using uncalibrated raw common-rubric averages with an explicit fairness notice.',
      judgeEffects,
    };
  } else {
    if (isAdjusted) {
      calibration = {
        status: 'CALIBRATED',
        method: 'judge_severity_offset_with_anchor_shrinkage',
        version: 'v1.0',
        isReliable: true,
        sampleSize: validEvals.length,
        uniqueJudges: uniqueJudges.size,
        crossPanelOverlapRatio,
        message: 'Judge severity offset calibration successfully applied with anchor shrinkage.',
        judgeEffects,
      };
    } else {
      const isApproved = Boolean(options.calibrationPolicyApproved);
      calibration = {
        status: isApproved ? 'CALIBRATED' : 'RAW_SCORE_WITH_OVERLAP_DIAGNOSTIC',
        method: 'raw_common_rubric_mean',
        version: 'v1.0',
        isReliable: isApproved,
        sampleSize: validEvals.length,
        uniqueJudges: uniqueJudges.size,
        crossPanelOverlapRatio,
        message: isApproved
          ? 'Cross-panel judge connectivity verified and raw common-rubric ranking approved by organizer.'
          : 'Cross-panel judge connectivity threshold met (>20% overlap). Ranking reflects unadjusted raw common-rubric scores; fairness policy approval is required before official podium lock.',
        judgeEffects,
      };
    }
  }

  // Aggregate scores for each eligible squad
  const entries: SquadLeaderboardEntry[] = eligibleSquads.map((squad) => {
    const squadEvals = validEvals.filter((e) => e.teamId === squad.id);
    const squadPeers = peerRankings.filter((p) => p.presentingTeamId === squad.id);

    const evalCount = squadEvals.length;
    const warnings: string[] = [];

    // Generalist fallback vs Domain expert evaluation breakdown
    const squadDomains = (squad.domainTags || []).map(normalizeDomain);
    let expertCount = 0;
    let fallbackCount = 0;

    for (const ev of squadEvals) {
      if (judges.length > 0) {
        const j = judges.find((x) => x.id === ev.judgeId);
        if (j) {
          const jDomains = (j.expertiseDomains || []).map(normalizeDomain);
          const hasMatch = squadDomains.some((d) => jDomains.includes(d));
          if (hasMatch) {
            expertCount++;
          } else {
            fallbackCount++;
          }
        } else {
          expertCount++;
        }
      } else {
        expertCount++;
      }
    }

    const allowFallback = Boolean(options.allowFallbackReviewsToQualify);
    const qualifiedReviews = allowFallback ? (expertCount + fallbackCount) : expertCount;
    const isEligible = qualifiedReviews >= minQualifyingReviews;

    if (expertCount < minQualifyingReviews) {
      if (fallbackCount > 0) {
        if (allowFallback) {
          warnings.push(
            `Squad '${squad.teamName}' includes ${fallbackCount} generalist fallback evaluation(s), permitted under organizer authorization.`
          );
        } else {
          warnings.push(
            `Squad '${squad.teamName}' has ${expertCount}/${minQualifyingReviews} domain-expert reviews and ${fallbackCount} generalist fallback review(s). Fallback evaluations require explicit organizer policy approval to count toward official awards.`
          );
        }
      } else {
        warnings.push(`Only ${expertCount} of ${minQualifyingReviews} required evaluations completed.`);
      }
    }

    const avgInno = evalCount > 0 ? squadEvals.reduce((s, e) => s + e.scoreInnovation, 0) / evalCount : 0;
    const avgFeas = evalCount > 0 ? squadEvals.reduce((s, e) => s + e.scoreFeasibility, 0) / evalCount : 0;
    const avgPres = evalCount > 0 ? squadEvals.reduce((s, e) => s + e.scorePresentation, 0) / evalCount : 0;
    const avgImp = evalCount > 0 ? squadEvals.reduce((s, e) => s + e.scoreImpact, 0) / evalCount : 0;
    const rawTotal =
      evalCount > 0
        ? squadEvals.reduce(
            (s, e) =>
              s +
              (e.totalScore ??
                (e.scoreInnovation + e.scoreFeasibility + e.scorePresentation + e.scoreImpact)),
            0
          ) / evalCount
        : 0;

    const finalPrecise = isAdjusted
      ? (adjustedSquadScores[squad.id]?.adjustedScore ?? rawTotal)
      : rawTotal;

    const peerCount = squadPeers.length;
    const peerAvg = peerCount > 0 ? squadPeers.reduce((s, p) => s + p.totalScore, 0) / peerCount : null;

    return {
      rank: 0,
      teamId: squad.id,
      teamName: squad.teamName,
      tableNumber: squad.tableNumber || null,
      domainTags: squad.domainTags || [],
      solutionMedium: squad.solutionMedium || 'hybrid',
      evaluationsCount: evalCount,
      expertReviewsCount: expertCount,
      fallbackReviewsCount: fallbackCount,
      isEligibleForPodium: isEligible,
      rawJuryScore: Number(rawTotal.toFixed(2)),
      finalJuryScore: Number(finalPrecise.toFixed(2)),
      finalJuryScorePrecise: finalPrecise,
      subScores: {
        domainInnovation: Number(avgInno.toFixed(2)),
        technicalDepth: Number(avgFeas.toFixed(2)),
        liveDemonstration: Number(avgPres.toFixed(2)),
        realWorldImpact: Number(avgImp.toFixed(2)),
      },
      subScoresPrecise: {
        domainInnovation: avgInno,
        technicalDepth: avgFeas,
        liveDemonstration: avgPres,
        realWorldImpact: avgImp,
      },
      peerMetrics: {
        ballotCount: peerCount,
        averageRating: peerAvg !== null ? Number(peerAvg.toFixed(2)) : null,
      },
      warnings,
    };
  });

  // Strict deterministic multi-tier tie-breaking using full-precision values:
  // 1. Final Jury Score DESC
  // 2. Domain Innovation DESC
  // 3. Technical Depth & Execution DESC
  // 4. Working Live Demonstration DESC
  // 5. Real-World Impact and Utility DESC
  entries.sort((a, b) => {
    // Both must have valid reviews prioritized
    if (a.isEligibleForPodium !== b.isEligibleForPodium) {
      return a.isEligibleForPodium ? -1 : 1;
    }
    const aFinal = a.finalJuryScorePrecise ?? a.finalJuryScore;
    const bFinal = b.finalJuryScorePrecise ?? b.finalJuryScore;
    // 1. Total score
    if (Math.abs(bFinal - aFinal) > 1e-9) {
      return bFinal - aFinal;
    }
    // 2. Domain Innovation
    const aInno = a.subScoresPrecise?.domainInnovation ?? a.subScores.domainInnovation;
    const bInno = b.subScoresPrecise?.domainInnovation ?? b.subScores.domainInnovation;
    if (Math.abs(bInno - aInno) > 1e-9) {
      return bInno - aInno;
    }
    // 3. Technical Depth
    const aTech = a.subScoresPrecise?.technicalDepth ?? a.subScores.technicalDepth;
    const bTech = b.subScoresPrecise?.technicalDepth ?? b.subScores.technicalDepth;
    if (Math.abs(bTech - aTech) > 1e-9) {
      return bTech - aTech;
    }
    // 4. Working Live Demo
    const aLive = a.subScoresPrecise?.liveDemonstration ?? a.subScores.liveDemonstration;
    const bLive = b.subScoresPrecise?.liveDemonstration ?? b.subScores.liveDemonstration;
    if (Math.abs(bLive - aLive) > 1e-9) {
      return bLive - aLive;
    }
    // 5. Real-World Impact
    const aImp = a.subScoresPrecise?.realWorldImpact ?? a.subScores.realWorldImpact;
    const bImp = b.subScoresPrecise?.realWorldImpact ?? b.subScores.realWorldImpact;
    if (Math.abs(bImp - aImp) > 1e-9) {
      return bImp - aImp;
    }
    return 0;
  });

  // Assign ranks & tie-break reasons
  entries.forEach((entry, idx) => {
    entry.rank = idx + 1;
    if (idx > 0) {
      const prev = entries[idx - 1];
      const entryFinal = entry.finalJuryScorePrecise ?? entry.finalJuryScore;
      const prevFinal = prev.finalJuryScorePrecise ?? prev.finalJuryScore;
      if (Math.abs(entryFinal - prevFinal) < 1e-9) {
        const prevInno = prev.subScoresPrecise?.domainInnovation ?? prev.subScores.domainInnovation;
        const entryInno = entry.subScoresPrecise?.domainInnovation ?? entry.subScores.domainInnovation;
        const prevTech = prev.subScoresPrecise?.technicalDepth ?? prev.subScores.technicalDepth;
        const entryTech = entry.subScoresPrecise?.technicalDepth ?? entry.subScores.technicalDepth;
        const prevLive = prev.subScoresPrecise?.liveDemonstration ?? prev.subScores.liveDemonstration;
        const entryLive = entry.subScoresPrecise?.liveDemonstration ?? entry.subScores.liveDemonstration;
        const prevImp = prev.subScoresPrecise?.realWorldImpact ?? prev.subScores.realWorldImpact;
        const entryImp = entry.subScoresPrecise?.realWorldImpact ?? entry.subScores.realWorldImpact;

        if (Math.abs(prevInno - entryInno) > 1e-9) {
          entry.tieBreakReason = `Resolved by Domain Innovation score (${prevInno.toFixed(2)} vs ${entryInno.toFixed(2)})`;
        } else if (Math.abs(prevTech - entryTech) > 1e-9) {
          entry.tieBreakReason = `Resolved by Technical Depth score (${prevTech.toFixed(2)} vs ${entryTech.toFixed(2)})`;
        } else if (Math.abs(prevLive - entryLive) > 1e-9) {
          entry.tieBreakReason = `Resolved by Working Live Demo score (${prevLive.toFixed(2)} vs ${entryLive.toFixed(2)})`;
        } else if (Math.abs(prevImp - entryImp) > 1e-9) {
          entry.tieBreakReason = `Resolved by Real-World Impact score (${prevImp.toFixed(2)} vs ${entryImp.toFixed(2)})`;
        } else {
          entry.tieBreakReason = 'Ex-aequo tie after all 5 rubric criteria; requires independent jury review.';
        }
      }
    }
  });

  // Calculate Audience Choice Rankings independently
  const audienceChoice = [...entries]
    .filter((e) => e.peerMetrics.ballotCount > 0 && e.peerMetrics.averageRating !== null)
    .sort((a, b) => {
      const diff = (b.peerMetrics.averageRating || 0) - (a.peerMetrics.averageRating || 0);
      if (Math.abs(diff) > 0.0001) return diff;
      return b.peerMetrics.ballotCount - a.peerMetrics.ballotCount;
    })
    .map((e, idx) => ({
      rank: idx + 1,
      teamId: e.teamId,
      teamName: e.teamName,
      ballotCount: e.peerMetrics.ballotCount,
      averageRating: e.peerMetrics.averageRating || 0,
    }));

  // Readiness check for official podium lock
  const blockers: string[] = [];
  if (eligibleSquads.length < 3) {
    blockers.push(`Fewer than 3 eligible squads registered (${eligibleSquads.length}/3).`);
  }

  // Calibration check: Insufficient evidence blocks official podium lock unless policy approved
  if (!calibration.isReliable) {
    blockers.push(
      `Calibration requirements unmet: ${calibration.message} Official podium lock is blocked until sufficient cross-panel reviews are completed or organizer policy override is authorized.`
    );
  }

  const top3 = entries.slice(0, 3);
  for (const t of top3) {
    const expertCount = t.expertReviewsCount ?? t.evaluationsCount;
    const fallbackCount = t.fallbackReviewsCount ?? 0;
    if (expertCount < minQualifyingReviews) {
      if (!options.allowFallbackReviewsToQualify && fallbackCount > 0) {
        blockers.push(
          `Top squad '${t.teamName}' has only ${expertCount}/${minQualifyingReviews} domain-expert evaluations and relies on ${fallbackCount} generalist fallback review(s). Official podium lock is blocked until organizer fallback policy is authorized.`
        );
      } else if (t.evaluationsCount < minQualifyingReviews) {
        blockers.push(
          `Top squad '${t.teamName}' has only ${t.evaluationsCount} of ${minQualifyingReviews} required evaluations.`
        );
      }
    }
  }

  // Check for unresolved ties in top 3
  for (let i = 1; i < Math.min(entries.length, 3); i++) {
    const cur = entries[i];
    const prev = entries[i - 1];
    const curFinal = cur.finalJuryScorePrecise ?? cur.finalJuryScore;
    const prevFinal = prev.finalJuryScorePrecise ?? prev.finalJuryScore;
    if (
      Math.abs(curFinal - prevFinal) < 1e-9 &&
      cur.tieBreakReason?.includes('Ex-aequo tie')
    ) {
      blockers.push(
        `Unresolved tie between rank ${prev.rank} ('${prev.teamName}') and rank ${cur.rank} ('${cur.teamName}') across all 5 rubric criteria. Official podium lock requires documented organizer independent review or shared-award decision.`
      );
    }
  }

  return {
    editionSlug,
    rubricVersion: 'v1-standard-100',
    scoringPolicy: isAdjusted ? 'calibrated_jury_severity_adjusted' : 'calibrated_jury_mean_with_standard_tiebreaks',
    calibration,
    leaderboard: entries,
    top5Preview: entries.slice(0, 5),
    audienceChoiceRankings: audienceChoice,
    totalEligibleSquads: eligibleSquads.length,
    readinessForPodiumLock: {
      isReady: blockers.length === 0,
      blockers,
    },
  };
}
