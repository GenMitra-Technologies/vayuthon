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
