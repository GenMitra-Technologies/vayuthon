export interface Participant {
  name: string;
  email: string;
  phone: string;
  ageCategory?: 'adult' | 'minor';
  dateOfBirth?: string;
  guardianName?: string;
  guardianRelationship?: string;
  guardianPhone?: string;
  college: string;
  collegeId?: string;
  degree: string;
  graduationYear: number;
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
  [key: string]: any;
}

export interface RegistrationFormProps {
  initialCaptain?: {
    name?: string;
    email?: string;
    phone?: string;
    college?: string;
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
