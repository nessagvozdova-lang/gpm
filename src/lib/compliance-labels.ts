export const complianceLabels: Record<string, string> = {
  DELETION: "Request data deletion",
  ACCESS: "Request access to personal data",
  CORRECTION: "Correct personal information",
  RESTRICTION: "Restrict data processing",
  OBJECTION: "Object to data processing",
  WITHDRAWAL: "Withdraw optional consent",
  RECEIVED: "Request received",
  IDENTITY_VERIFICATION_REQUIRED: "Identity verification required",
  UNDER_REVIEW: "Under review",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  REJECTED: "Rejected with reason",
  APPROVED: "Approved",
  IN_TRANSIT: "In transit",
  RECEIVED_BY_STORE: "Received by store",
  REFUNDED: "Refund confirmed",
  CLOSED: "Closed",
  PENDING: "Pending review",
  ACTIVE: "Subscribed",
  SUPPRESSED: "Unsubscribed",
  NONE: "Not subscribed",
};
export const complianceLabel = (value: string) =>
  complianceLabels[value] || value;
export const returnReasonLabels: Record<string, string> = {
  WITHDRAWAL: "Withdrawal from purchase",
  DAMAGED: "Damaged product",
  INCORRECT: "Incorrect product",
  OTHER: "Other reason",
};
