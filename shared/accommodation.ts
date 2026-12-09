export const accommodationCheckInDate = '18 December 2026';

export const accommodationArrivalWindows = {
  before_9: 'Before 9 AM',
  '09_12': '9 AM to noon',
  '12_18': 'Noon to 6 PM',
  after_18: 'After 6 PM',
} as const;

export type AccommodationArrivalWindow = keyof typeof accommodationArrivalWindows;

export function isAccommodationArrivalWindow(value: unknown): value is AccommodationArrivalWindow {
  return typeof value === 'string' && Object.hasOwn(accommodationArrivalWindows, value);
}

export const accommodationPolicy = {
  spaces: 'Free resting areas are available. Boys and girls have separate rooms.',
  allotment: 'Places are allotted first-come, first-served, subject to availability. Organizers confirm allotments by email or WhatsApp.',
  packing: 'Bring your own bedsheet, pillow, and college ID for hygiene, comfort, and verification.',
  conduct: 'Rest rooms are for registered participants only. Follow the quiet hours and volunteers’ instructions.',
  belongings: 'Keep your belongings safe. You are responsible for them.',
  damage: 'Take care of the rooms, furniture, and campus property. Report any existing or new damage to a volunteer as soon as you notice it.',
  changes: 'Organizers may change or cancel an allotment if the rules are broken.',
} as const;

export const accommodationRules = Object.values(accommodationPolicy);

export const accommodationAcknowledgments = {
  rules: 'I have read and agree to the rest room rules.',
  availability: 'I understand accommodation is subject to availability and is not guaranteed.',
  bringables: 'I will bring my own bedsheet, pillow and college ID.',
  belongings: 'I am responsible for my own belongings and will follow the volunteers’ instructions.',
  contact: 'The details I have given are correct, and I agree to be contacted about my allotment.',
} as const;

export const accommodationConsentVersion = '2026-11-27';
export const accommodationReceipt = 'Your request is received. We will confirm your allotment before the event.';
export const outstationOnlyMessage = 'Accommodation is for outstation teams only.';
export const accommodationRemarkMaxLength = 1000;
