export const eventFacts = {
  name: 'VAYUTHON 2026',
  organizer: 'GenMitra Innovations LLP',
  format: '24-hour open-innovation hackathon',
  registrationStatus: 'REGISTRATION_CLOSED',
  registrationOpening: 'To be announced',
  registrationFee: 999,
  feeUnit: 'per squad',
  minTeamSize: 1,
  maxTeamSize: 5,
  allowSolo: true,
  plannedStartDate: '2026-12-19',
  plannedEndDate: '2026-12-20',
  dateStatus: 'planned',
  plannedDateLabel: 'Planned for 19–20 December 2026; confirmation pending',
  venueName: 'Chalapathi University',
  venueAddress: 'Mothadaka, Guntur, Andhra Pradesh',
  venueStatus: 'proposed',
  venueLabel: 'Proposed venue: Chalapathi University, Mothadaka, Guntur, Andhra Pradesh; written confirmation pending',
  attendanceTarget: 'Targeting 500+ participants',
  prizeStatus: 'funding_pending',
  prizeLabel: 'Prize funding and amounts will be announced after funding is secured.',
  competitionLabel: 'One open-innovation competition. The ten inspiration sparks are optional examples, not mandatory tracks.',
} as const;

export const eventDescription = `${eventFacts.name} is a ${eventFacts.format} organized by ${eventFacts.organizer}. ${eventFacts.plannedDateLabel}. Registration opening date: ${eventFacts.registrationOpening}.`;

export const eventStructuredData = {
  '@context': 'https://schema.org',
  '@type': 'Event',
  name: eventFacts.name,
  description: eventDescription,
  organizer: {
    '@type': 'Organization',
    name: eventFacts.organizer,
  },
  offers: {
    '@type': 'Offer',
    price: String(eventFacts.registrationFee),
    priceCurrency: 'INR',
    availability: 'https://schema.org/OutOfStock',
    description: `Registration is closed. Fee is ₹${eventFacts.registrationFee} ${eventFacts.feeUnit} for ${eventFacts.minTeamSize}–${eventFacts.maxTeamSize} members, including solo participants.`,
  },
};
