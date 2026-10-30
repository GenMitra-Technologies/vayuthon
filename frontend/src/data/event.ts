export interface SparkItem {
  number: number;
  title: string;
  category?: string;
  summary: string;
  prompts?: string[];
}

export interface EventData {
  name: string;
  tagline: string;
  dates: {
    start: string;
    end: string;
    display: string;
    year: number;
  };
  venue: {
    name: string;
    campus: string;
    address: string;
    location: string;
    city: string;
    state: string;
    pincode: string;
    fullAddress: string;
    mapQuery: string;
  };
  squad: {
    minSize: number;
    maxSize: number;
    fee: number;
    feeDisplay: string;
  };
  meals: {
    included: boolean;
    description: string;
    schedule: string;
  };
  logistics: {
    accommodation: boolean;
    shuttles: boolean;
  };
  registration: {
    opensAt: string | null; // ISO string e.g. "2026-11-15T09:00:00+05:30" or null
  };
  innovation: {
    mode: 'open_innovation';
    hasOptionalSparks: boolean; // false = pure Open Innovation (hides sparks section & tracks links). true = shows optional challenge spaces / inspiration sparks
    sparksLabel: string; // "Inspiration Sparks" / "Optional Challenge Spaces"
    sparks?: SparkItem[]; // Optional challenge spaces list if added
  };
  invitationLetter: {
    issued: boolean; // false = blurs preview and shows "in issuance", true = reveals letter & enables download
    pdfUrl?: string;
  };
  prizes?: {
    totalPool?: string;
    firstPlace?: string;
    secondPlace?: string;
    thirdPlace?: string;
    internship?: {
      offeringOrganization?: string;
      duration?: string;
      stipend?: string;
    };
  };
  contacts: {
    helpdeskEmail: string;
    helpdeskPhone: string;
    facultyConvener?: {
      name: string;
      title: string;
      phone?: string;
      email?: string;
    } | null;
  };
}

export const eventData: EventData = {
  name: 'VAYUTHON 2026',
  tagline: 'Nationwide 24-Hour Hardware & Software Hackathon',
  dates: {
    start: '2026-12-19T08:00:00+05:30',
    end: '2026-12-20T10:00:00+05:30',
    display: '19–20 December 2026',
    year: 2026,
  },
  venue: {
    name: 'Chalapathi University',
    campus: 'AR Nagar, Mothadaka',
    address: 'AR Nagar, Mothadaka, Guntur 522016',
    location: 'Mothadaka, Guntur, Andhra Pradesh',
    city: 'Guntur',
    state: 'Andhra Pradesh',
    pincode: '522016',
    fullAddress: 'Chalapathi University, AR Nagar, Mothadaka, Guntur, Andhra Pradesh 522016',
    mapQuery: 'Chalapathi+University+Mothadaka+Guntur',
  },
  squad: {
    minSize: 1,
    maxSize: 5,
    fee: 999,
    feeDisplay: '₹999',
  },
  meals: {
    included: true,
    description: 'Saturday lunch and Saturday dinner only are included in the squad registration fee. The event concludes Sunday morning.',
    schedule: 'Saturday Lunch & Saturday Dinner',
  },
  logistics: {
    accommodation: false,
    shuttles: false,
  },
  registration: {
    opensAt: null, // Owner will supply the date when confirmed
  },
  innovation: {
    mode: 'open_innovation',
    hasOptionalSparks: false, // Default false: pure Open Innovation. When false, the sparks section and tracks links in header/navigation are hidden.
    sparksLabel: 'Inspiration Sparks', // Optional Challenge Spaces
    sparks: [], // When sparks/challenge spaces are added, populate here and set hasOptionalSparks: true
  },
  invitationLetter: {
    issued: false, // Default false: blurred until officially issued by Chalapathi University
    pdfUrl: '/documents/VAYUTHON_2026_Official_Invitation_Letter.pdf',
  },
  // Optional prize amounts and paid internship fields; rendered only when set
  prizes: undefined,
  contacts: {
    helpdeskEmail: 'vayuthon@genmitra.com',
    helpdeskPhone: '+91 7399994699',
    facultyConvener: null, // Rendered only when set
  },
};

export default eventData;
