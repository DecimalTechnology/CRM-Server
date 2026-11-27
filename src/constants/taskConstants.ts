export const TASK_TYPES = [
  "Follow-up",
  "Call",
  "Meeting",
  "Email",
  "Send Proposal",
  "Demo",
  "Other",
] as const;

export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_STATUSES = [
  "Pending",
  "In Progress",
  "Completed",
  "Rejected",
  "Cancelled",
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ["Low", "Medium", "High"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const RELATED_TYPES = [
  "Lead",
  "Contact",
  "Deal",
  "General",
  "General Task",
] as const;
export type RelatedType = (typeof RELATED_TYPES)[number];

export const TASK_ACTIONS = [
  "CREATED",
  "ASSIGNED",
  "REASSIGNED",
  "EDITED",
  "STATUS_CHANGED",
  "COMPLETED",
  "REJECTED",
  "REOPENED",
  "CANCELLED",
  "DELETED",
] as const;

export type TaskAction = (typeof TASK_ACTIONS)[number];
