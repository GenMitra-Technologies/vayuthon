#!/usr/bin/env node
/**
 * TEST FIXTURE GENERATOR - MOCK COLLEGE REGISTRATIONS
 * Generates synthetic test teams and participants across multiple colleges
 * for testing leaderboard ranking calculations, tie-breaks, and scopes.
 *
 * NOTE: For testing purposes only. Easily cleanable.
 */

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

export function generateMockRegistrations(collegeList = []) {
  if (!collegeList.length) {
    collegeList = [
      { id: 'col-chalapathi-univ', name: 'Chalapathi University' },
      { id: 'col-vignan-univ', name: "Vignan's Foundation for Science, Technology and Research" },
      { id: 'col-kl-univ', name: 'K L Deemed to be University' },
      { id: 'col-rvr-jc', name: 'R.V.R. & J.C. College of Engineering' },
      { id: 'col-bapatla-eng', name: 'Bapatla Engineering College' },
      { id: 'col-andhra-loyo', name: 'Andhra Loyola Institute of Engineering and Technology' },
    ];
  }

  const generatedSquads = [];

  collegeList.forEach((college, cIdx) => {
    // Generate 1-4 squads per college with varying builder counts
    const squadCount = (cIdx % 4) + 1;
    for (let s = 1; s <= squadCount; s++) {
      const theme = HACKATHON_THEMES[(cIdx + s) % HACKATHON_THEMES.length];
      const memberCount = (s % 3) + 2; // 2 to 4 members
      const members = [];

      for (let m = 1; m <= memberCount; m++) {
        members.push({
          name: `Builder ${college.name.slice(0, 3)} ${s}-${m}`,
          email: `builder_${cIdx}_${s}_${m}@${college.name.toLowerCase().replace(/[^a-z]/g, '').slice(0, 8)}.edu`,
          phone: `98765${String(cIdx).padStart(2, '0')}${String(s).padStart(2, '0')}${m}`,
          college: college.name,
          collegeId: college.id,
          degree: 'B.Tech CSE',
          graduationYear: 2026,
          isCaptain: m === 1,
          theme,
          referralCode: s === 1 ? 'AMB-AP-01' : undefined,
        });
      }

      generatedSquads.push({
        teamName: `${college.name.split(' ')[0]} Innovators ${s}`,
        problemStatementTitle: `Next-gen autonomous prototype for ${theme}`,
        solutionMedium: s % 2 === 0 ? 'hardware' : 'hybrid',
        theme,
        captainConsent: true,
        preferredProvider: 'free_exemption',
        participants: members,
      });
    }
  });

  return generatedSquads;
}

if (process.argv[1] && process.argv[1].endsWith('generate-mock-registrations.mjs')) {
  const squads = generateMockRegistrations();
  console.log(`Generated ${squads.length} mock squads across ${new Set(squads.flatMap(s => s.participants.map(p => p.college))).size} colleges.`);
  console.log(JSON.stringify(squads.slice(0, 2), null, 2));
}
