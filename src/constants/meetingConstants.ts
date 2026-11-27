export const MEETING_STATUSES = ["Scheduled", "Completed", "Cancelled"] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export const MEETING_REPEAT_TYPES = [
  "None",
  "Daily",
  "Weekly",
  "Monthly",
  "Yearly",
  "Custom",
] as const;
export type MeetingRepeatType = (typeof MEETING_REPEAT_TYPES)[number];

export const MEETING_REMINDER_OPTIONS = [
  "None",
  "At time of meeting",
  "5 minutes before",
  "10 minutes before",
  "15 minutes before",
  "30 minutes before",
  "1 hour before",
  "2 hours before",
  "1 day before",
] as const;
export type MeetingReminderOption = (typeof MEETING_REMINDER_OPTIONS)[number];

export const MEETING_RELATED_TYPES = [
  "Lead",
  "Contact",
  "Deal",
  "Others",
  "None",
] as const;
export type MeetingRelatedType = (typeof MEETING_RELATED_TYPES)[number];

