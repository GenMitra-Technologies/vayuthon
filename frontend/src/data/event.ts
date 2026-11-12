export interface EventTrack {
  id: string;
  name: string;
  description: string;
  category?: string;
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
    accommodationNotice: string;
    shuttles: boolean;
  };
  facilities: string;
  registration: {
    status: 'REGISTRATION_OPEN' | 'REGISTRATION_CLOSED';
    opensAt: string | null;
    closesAt: string; // ISO timestamp
  };
  innovation: {
    mode: 'open_innovation';
  };
  tracks?: EventTrack[];
  invitationLetter: {
    issued: boolean;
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
    socialHandle: string;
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
  tagline: '24-Hour Open Innovation Hackathon',
  dates: {
    start: '2026-12-19T09:00:00+05:30',
    end: '2026-12-20T09:00:00+05:30',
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
    fullAddress: 'Chalapathi University, AR Nagar, Mothadaka, Guntur 522016, Andhra Pradesh',
    mapQuery: 'Chalapathi+University+Mothadaka+Guntur',
  },
  squad: {
    minSize: 1,
    maxSize: 5,
    fee: 499,
    feeDisplay: '₹499',
  },
  meals: {
    included: false,
    description: 'Meals are not included in the ₹499 squad registration fee. Participants can arrange their own food or buy from stalls.',
    schedule: 'Meals not included (self-arranged / stalls)',
  },
  logistics: {
    accommodation: true,
    accommodationNotice: 'Available only for outstation participants; contact the helpdesk to request it.',
    shuttles: false,
  },
  facilities: '24/7 power sockets, workbenches, and campus Wi-Fi (no LAN cables). Bring your own extension strip. Meals are not included in the registration fee.',
  registration: {
    status: 'REGISTRATION_OPEN',
    opensAt: '2026-11-01T00:00:00+05:30',
    closesAt: '2026-12-15T23:59:00+05:30',
  },
  innovation: {
    mode: 'open_innovation',
  },
  tracks: [], // Empty by default for pure Open Innovation; populate to dynamically activate tracks
  invitationLetter: {
    issued: false,
    pdfUrl: '/documents/VAYUTHON_2026_Official_Invitation_Letter.pdf',
  },
  prizes: undefined,
  contacts: {
    helpdeskEmail: 'vayuthon@genmitra.com',
    helpdeskPhone: '+91 7399994699',
    socialHandle: '@vayuthon',
    facultyConvener: null,
  },
};

export const hasTracks = Boolean(eventData.tracks && eventData.tracks.length > 0);

export default eventData;
