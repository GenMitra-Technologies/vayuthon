interface Participant {
  userId?: string | null;
  name: string;
  email: string;
  phone?: string;
  college?: string;
  degree?: string;
  graduationYear?: number;
  isCaptain?: boolean;
}

export interface SquadRegistration {
  id: string;
  publicId?: string | null;
  teamName: string;
  tableNumber?: string | null;
  plan?: string | null;
  originalPrice?: number;
  amountPaid?: number;
  problemStatement: string;
  medium: string;
  captain: {
    userId?: string | null;
    name: string;
    email: string;
    phone: string;
  };
  status: string;
  participantCount: number;
  checkedInCount?: number;
  participants?: Participant[];
  payment?: {
    orderId?: string;
    provider?: string;
    amount?: number;
    status?: string;
    plan?: string | null;
  } | null;
  assignments?: Array<{
    id: string;
    staffId: string;
    assignmentType: 'mentor' | 'jury';
    createdAt?: string;
    staff?: { id: string; fullName: string; email: string; role?: string } | null;
  }>;
  evaluations?: Array<{
    id: string;
    judgeId: string;
    roundKind?: string;
    totalScore: number | string;
    status: string;
    updatedAt?: string;
    judge?: { id: string; fullName: string; email: string } | null;
  }>;
  createdAt?: string;
}
