export const submissionFields = {
  githubUrl: { label: 'GitHub or GitLab repository', hint: 'Give the jury read access.', column: 'github_url' },
  sourceArchiveUrl: { label: 'Source archive', hint: 'Share a downloadable ZIP or other source archive the jury can open.', column: 'source_archive_url' },
  demoVideoUrl: { label: 'Walkthrough video', hint: 'Share a video link the jury can open.', column: 'demo_video_url' },
  liveDemoUrl: { label: 'Live demo', hint: 'Share a working deployment the jury can access.', column: 'live_demo_url' },
  evidenceUrl: { label: 'Project evidence', hint: 'Share files or a folder the jury can open.', column: 'evidence_url' },
  resultsSummary: { label: 'Results summary', hint: 'Summarize the experiment, simulation, or findings.', column: 'results_summary' },
} as const;

export type SubmissionField = keyof typeof submissionFields;
export type SubmissionArtifacts = Partial<Record<SubmissionField, string>>;
const source = ['githubUrl', 'sourceArchiveUrl'] as const;
const demo = ['demoVideoUrl', 'liveDemoUrl'] as const;
const requirements = {
  software: [
    { fields: source, message: 'Add a repository or source archive.' },
    { fields: demo, message: 'Add a live demo or walkthrough video.' },
  ],
  hardware: [
    { fields: ['demoVideoUrl'], message: 'Add a prototype walkthrough video.' },
    { fields: ['evidenceUrl'], message: 'Add a link to your hardware build evidence.' },
  ],
  hybrid: [
    { fields: source, message: 'Add a repository or source archive for the software or firmware.' },
    { fields: ['demoVideoUrl'], message: 'Add a video showing the hardware and software working together.' },
  ],
  deeptech_other: [
    { fields: ['evidenceUrl'], message: 'Add a link to your primary project artifact.' },
    { fields: ['demoVideoUrl', 'resultsSummary'], message: 'Add a walkthrough video or a results summary.' },
  ],
} as const satisfies Record<string, readonly { fields: readonly SubmissionField[]; message: string }[]>;

export function getSubmissionPath(medium?: string | null) {
  switch (medium) {
    case 'hardware':
    case 'software':
    case 'hybrid':
    case 'deeptech_other':
      return medium;
    default:
      return 'software';
  }
}

export function getSubmissionRequirements(medium?: string | null) {
  return requirements[getSubmissionPath(medium)];
}

export function validateSubmissionArtifacts(medium: string | null | undefined, artifacts: SubmissionArtifacts) {
  return getSubmissionRequirements(medium)
    .filter(({ fields }) => !fields.some(field => artifacts[field]?.trim()))
    .map(({ message }) => message);
}

export const submissionPathFields = {
  software: ['githubUrl', 'sourceArchiveUrl', 'demoVideoUrl', 'liveDemoUrl', 'evidenceUrl'],
  hardware: ['demoVideoUrl', 'evidenceUrl', 'githubUrl'],
  hybrid: ['githubUrl', 'sourceArchiveUrl', 'demoVideoUrl', 'liveDemoUrl', 'evidenceUrl'],
  deeptech_other: ['evidenceUrl', 'demoVideoUrl', 'resultsSummary', 'githubUrl'],
} as const satisfies Record<keyof typeof requirements, readonly SubmissionField[]>;

export function readSubmissionArtifacts(record: Partial<Record<(typeof submissionFields)[SubmissionField]['column'], string | null>>) {
  const artifacts: SubmissionArtifacts = {};
  for (const field of Object.keys(submissionFields) as SubmissionField[]) {
    const value = record[submissionFields[field].column];
    if (value) artifacts[field] = value;
  }
  return artifacts;
}
