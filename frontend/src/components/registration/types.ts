import type { ParticipantAffiliation } from '../../../../shared/participant-affiliation';
export interface Participant extends ParticipantAffiliation {
  name: string;
  email: string;
  phone: string;
  college: string;
  collegeId?: string;
  degree: string;
  graduationYear: number | string | null;
  isCaptain: boolean;
  theme?: string;
  referralCode?: string;
}

export type SolutionMedium = 'software' | 'hardware' | 'hybrid' | 'deeptech_other';
export type PaymentProvider = 'razorpay' | 'cashfree' | 'cash_on_site';

export interface RegistrationSuccessData {
  teamId?: string;
  teamCode?: string;
  teamName?: string;
  amount?: number;
  provider?: string;
  paymentId?: string;
  orderId?: string;
  payment?: { deferred?: boolean; fee?: number; originalFee?: number; discount?: number; couponCode?: string; plan?: { id: string; name: string; price: number; mealsIncluded: boolean }; required?: boolean; provider?: string; orderId?: string; amountSubunits?: number; paymentSessionId?: string; currency?: string; checkoutKeyId?: string };
  [key: string]: any;
}

export interface RegistrationFormProps {
  initialCaptain?: {
    name?: string;
    email?: string;
    phone?: string;
    participantStatus?: ParticipantAffiliation['participantStatus'];
    college?: string | null;
    collegeId?: string | null;
    degree?: string | null;
    graduationYear?: number | string | null;
    organization?: string | null;
    jobRole?: string | null;
  };
  onSuccess?: (teamData: RegistrationSuccessData) => void;
  onCancel?: () => void;
  isInsideDashboard?: boolean;
  endpoint?: string;
  authToken?: string | null;
  registrationLabel?: string;
  spotPaymentMode?: 'portal' | 'cash' | 'both';
  enabledGateways?: Array<'razorpay' | 'cashfree'>;
}
