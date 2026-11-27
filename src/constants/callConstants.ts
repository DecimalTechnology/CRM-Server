export const CALL_TYPES = ["Outbound", "Inbound"] as const;
export type CallType = (typeof CALL_TYPES)[number];

export const CALL_STATUSES = [
  "Scheduled",
  "Completed",
  "Cancelled",
  "Missed",
  "Overdue",
] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];

export const CALL_REMINDERS = [
  "None",
  "5 minutes before",
  "10 minutes before",
  "15 minutes before",
  "30 minutes before",
  "1 hours before",
] as const;
export type CallReminder = (typeof CALL_REMINDERS)[number];

export const CALL_PURPOSES = [
  "Follow-up",
  "Prospecting",
  "Proposal Discussion",
  "Negotiation",
  "Demo",
  "Project Update",
  "Support",
  "General",
] as const;
export type CallPurpose = (typeof CALL_PURPOSES)[number];

export const CALL_RESULTS = [
  "Interested",
  "Not Interested",
  "Follow-up Needed",
  "Call Back Later",
  "Left Voicemail",
  "Busy",
  "Wrong Number",
  "Meeting Scheduled",
] as const;
export type CallResult = (typeof CALL_RESULTS)[number];

export const CALL_FOR_TYPES = [
  "Lead",
  "Contact",
  "Deal",
  "Others",
] as const;
export type CallForType = (typeof CALL_FOR_TYPES)[number];

