export const CAMPAIGN_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'PENDING_PAYMENT',
  'SCHEDULED',
  'ACTIVE',
  'PAUSED',
  'SUBMISSIONS_CLOSED',
  'MEASURING',
  'UNDER_VERIFICATION',
  'REWARDS_FINALISED',
  'PAYOUTS_PROCESSING',
  'COMPLETED',
  'CANCELLED',
  'REFUNDED',
  'DISPUTED',
] as const;

export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** Allowed transitions. Anything not listed is rejected. */
export const CAMPAIGN_TRANSITIONS: Readonly<Record<CampaignStatus, readonly CampaignStatus[]>> = {
  DRAFT: ['PENDING_REVIEW', 'CANCELLED'],
  PENDING_REVIEW: ['PENDING_PAYMENT', 'DRAFT', 'CANCELLED'],
  PENDING_PAYMENT: ['SCHEDULED', 'ACTIVE', 'CANCELLED'],
  SCHEDULED: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['PAUSED', 'SUBMISSIONS_CLOSED', 'DISPUTED'],
  PAUSED: ['ACTIVE', 'SUBMISSIONS_CLOSED', 'DISPUTED'],
  SUBMISSIONS_CLOSED: ['MEASURING', 'DISPUTED'],
  MEASURING: ['UNDER_VERIFICATION', 'DISPUTED'],
  UNDER_VERIFICATION: ['REWARDS_FINALISED', 'DISPUTED'],
  REWARDS_FINALISED: ['PAYOUTS_PROCESSING', 'REFUNDED', 'DISPUTED'],
  PAYOUTS_PROCESSING: ['COMPLETED', 'DISPUTED'],
  COMPLETED: [],
  CANCELLED: ['REFUNDED'],
  REFUNDED: [],
  DISPUTED: ['UNDER_VERIFICATION', 'REWARDS_FINALISED', 'CANCELLED'],
};

export class InvalidCampaignTransitionError extends Error {
  constructor(
    readonly from: CampaignStatus,
    readonly to: CampaignStatus,
  ) {
    super(`Campaign cannot move from ${from} to ${to}`);
    this.name = 'InvalidCampaignTransitionError';
  }
}

export function canTransition(from: CampaignStatus, to: CampaignStatus): boolean {
  return CAMPAIGN_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: CampaignStatus, to: CampaignStatus): void {
  if (!canTransition(from, to)) throw new InvalidCampaignTransitionError(from, to);
}

/** Statuses in which money has been received and must be either paid out or refunded. */
export const FUNDED_STATUSES: readonly CampaignStatus[] = [
  'SCHEDULED',
  'ACTIVE',
  'PAUSED',
  'SUBMISSIONS_CLOSED',
  'MEASURING',
  'UNDER_VERIFICATION',
  'REWARDS_FINALISED',
  'PAYOUTS_PROCESSING',
  'DISPUTED',
];

/** Creators may join and submit only while a campaign is active. */
export function acceptsSubmissions(status: CampaignStatus): boolean {
  return status === 'ACTIVE';
}
