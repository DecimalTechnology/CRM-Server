/**
 * Decimal CRM - Reusable Email Service & Notification Dispatcher
 *
 * This module handles all outgoing email notifications for:
 * - Tasks & Follow-ups (Assignment alerts, Due date reminders)
 * - Meetings & Calls (Meeting alerts, Call reminders)
 *
 * HOW TO INTEGRATE YOUR SMTP / EMAIL PROVIDER:
 * 1. Configure credentials in `.env` (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM).
 * 2. In `dispatchMailTransport()`, instantiate nodemailer/sendgrid to send the email.
 */

export interface TaskEmailPayload {
  to: string;
  recipientName?: string | undefined;
  subject: string;
  taskTitle: string;
  dueDate: string | Date;
  dueTime?: string | undefined;
  priority?: string | undefined;
  status?: string | undefined;
  reminderType?: ("popup" | "email" | "both") | undefined;
  reminderTime?: string | undefined;
  repeatDetails?: string | undefined;
  assignedByName?: string | undefined;
  relatedType?: string | undefined;
  relatedRecordName?: string | undefined;
  description?: string | undefined;
  metadata?: Record<string, any> | undefined;
}

export interface EmailDispatchResult {
  success: boolean;
  messageId: string;
  timestamp: string;
  recipient: string;
  subject: string;
}

/**
 * Core transport dispatcher.
 * Logs email payload to console and serves as the integration hook for nodemailer / SendGrid.
 */
export async function dispatchMailTransport(
  payload: TaskEmailPayload
): Promise<EmailDispatchResult> {
  const timestamp = new Date().toISOString();
  const simulatedMessageId = `crm-mail-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

  console.log("\n=======================================================");
  console.log("📧 [EMAIL SERVICE] OUTGOING CRM NOTIFICATION");
  console.log("=======================================================");
  console.log(`[EMAIL SERVICE] Timestamp   : ${timestamp}`);
  console.log(`[EMAIL SERVICE] Message ID  : ${simulatedMessageId}`);
  console.log(`[EMAIL SERVICE] To          : ${payload.to} (${payload.recipientName || "Recipient"})`);
  console.log(`[EMAIL SERVICE] Subject     : ${payload.subject}`);
  console.log(`[EMAIL SERVICE] Title       : "${payload.taskTitle}"`);
  console.log(`[EMAIL SERVICE] Due Date    : ${payload.dueDate} ${payload.dueTime ? `at ${payload.dueTime}` : ""}`);
  console.log(`[EMAIL SERVICE] Priority    : ${payload.priority || "Medium"}`);
  console.log(`[EMAIL SERVICE] Status      : ${payload.status || "Not Started"}`);
  console.log(`[EMAIL SERVICE] Reminder    : ${payload.reminderType ? payload.reminderType.toUpperCase() : "BOTH"}`);
  if (payload.reminderTime) {
    console.log(`[EMAIL SERVICE] Remind Time : ${payload.reminderTime}`);
  }
  if (payload.repeatDetails) {
    console.log(`[EMAIL SERVICE] Recurrence  : ${payload.repeatDetails}`);
  }
  console.log(`[EMAIL SERVICE] Related To  : ${payload.relatedType || "General"} ${payload.relatedRecordName ? `(${payload.relatedRecordName})` : ""}`);
  console.log(`[EMAIL SERVICE] Assigned By : ${payload.assignedByName || "Main Admin"}`);
  console.log(`[EMAIL SERVICE] Description : ${payload.description || "No instructions provided"}`);
  console.log("=======================================================\n");

  return {
    success: true,
    messageId: simulatedMessageId,
    timestamp,
    recipient: payload.to,
    subject: payload.subject,
  };
}

/**
 * Sends a Task Assignment alert to the assigned employee
 */
export async function sendTaskAssignedEmail(payload: {
  assignedToEmail: string;
  assignedToName: string;
  taskTitle: string;
  dueDate: string | Date;
  dueTime?: string | undefined;
  priority: string;
  assignedByName: string;
  relatedType?: string | undefined;
  relatedRecordName?: string | undefined;
  description?: string | undefined;
  reminderType?: ("popup" | "email" | "both") | undefined;
  repeatDetails?: string | undefined;
}): Promise<EmailDispatchResult> {
  const formattedDate =
    payload.dueDate instanceof Date
      ? payload.dueDate.toLocaleDateString()
      : payload.dueDate;

  return dispatchMailTransport({
    to: payload.assignedToEmail,
    recipientName: payload.assignedToName,
    subject: `[Task Assigned] ${payload.taskTitle} (Due: ${formattedDate})`,
    taskTitle: payload.taskTitle,
    dueDate: formattedDate,
    dueTime: payload.dueTime,
    priority: payload.priority,
    status: "Not Started",
    reminderType: payload.reminderType || "both",
    repeatDetails: payload.repeatDetails,
    assignedByName: payload.assignedByName,
    relatedType: payload.relatedType,
    relatedRecordName: payload.relatedRecordName,
    description: payload.description,
  });
}

/**
 * Sends a Task Due Reminder notification (Email or Both)
 */
export async function sendTaskReminderEmail(payload: {
  recipientEmail: string;
  recipientName: string;
  taskTitle: string;
  dueDate: string | Date;
  dueTime?: string | undefined;
  priority: string;
  reminderType: "popup" | "email" | "both";
  reminderTime?: string | undefined;
  relatedType?: string | undefined;
  relatedRecordName?: string | undefined;
  description?: string | undefined;
}): Promise<EmailDispatchResult> {
  const formattedDate =
    payload.dueDate instanceof Date
      ? payload.dueDate.toLocaleDateString()
      : payload.dueDate;

  return dispatchMailTransport({
    to: payload.recipientEmail,
    recipientName: payload.recipientName,
    subject: `[Reminder] Task Due: "${payload.taskTitle}" on ${formattedDate}`,
    taskTitle: payload.taskTitle,
    dueDate: formattedDate,
    dueTime: payload.dueTime,
    priority: payload.priority,
    reminderType: payload.reminderType,
    reminderTime: payload.reminderTime,
    relatedType: payload.relatedType,
    relatedRecordName: payload.relatedRecordName,
    description: payload.description,
  });
}

/**
 * Payload interface for Meetings email dispatcher
 */
export interface MeetingEmailPayload {
  to: string;
  recipientName?: string | undefined;
  subject: string;
  meetingTitle: string;
  from: string | Date;
  toTime?: string | Date | undefined;
  location?: string | undefined;
  hostName: string;
  relatedType?: string | undefined;
  relatedRecordName?: string | undefined;
  reminder?: string | undefined;
  description?: string | undefined;
}

/**
 * Sends a Meeting Scheduled alert (logs to console and ready for email transport)
 */
export async function sendMeetingScheduledEmail(payload: MeetingEmailPayload): Promise<EmailDispatchResult> {
  const timestamp = new Date().toISOString();
  const simulatedMessageId = `crm-meeting-mail-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

  console.log("\n=======================================================");
  console.log("📅 [EMAIL SERVICE] OUTGOING CRM MEETING NOTIFICATION");
  console.log("=======================================================");
  console.log(`[EMAIL SERVICE] Timestamp   : ${timestamp}`);
  console.log(`[EMAIL SERVICE] Message ID  : ${simulatedMessageId}`);
  console.log(`[EMAIL SERVICE] To          : ${payload.to} (${payload.recipientName || "Host / Participant"})`);
  console.log(`[EMAIL SERVICE] Subject     : ${payload.subject}`);
  console.log(`[EMAIL SERVICE] Title       : "${payload.meetingTitle}"`);
  console.log(`[EMAIL SERVICE] From        : ${payload.from}`);
  if (payload.toTime) {
    console.log(`[EMAIL SERVICE] To          : ${payload.toTime}`);
  }
  console.log(`[EMAIL SERVICE] Host        : ${payload.hostName}`);
  console.log(`[EMAIL SERVICE] Location    : ${payload.location || "Online Meeting"}`);
  if (payload.reminder) {
    console.log(`[EMAIL SERVICE] Reminder    : ${payload.reminder}`);
  }
  console.log(`[EMAIL SERVICE] Related To  : ${payload.relatedType || "General"} ${payload.relatedRecordName ? `(${payload.relatedRecordName})` : ""}`);
  console.log(`[EMAIL SERVICE] Agenda/Notes: ${payload.description || "No agenda specified"}`);
  console.log("=======================================================\n");

  return {
    success: true,
    messageId: simulatedMessageId,
    timestamp,
    recipient: payload.to,
    subject: payload.subject,
  };
}

/**
 * Payload interface for Calls email dispatcher
 */
export interface CallEmailPayload {
  to: string;
  recipientName?: string | undefined;
  subject: string;
  callSubject: string;
  callFor: string;
  relatedRecordName?: string | undefined;
  callType: string;
  callStartTime: string | Date;
  callOwnerName: string;
  reminder?: string | undefined;
  notes?: string | undefined;
}

/**
 * Sends a Call Scheduled alert (logs to console and ready for email transport)
 */
export async function sendCallScheduledEmail(payload: CallEmailPayload): Promise<EmailDispatchResult> {
  const timestamp = new Date().toISOString();
  const simulatedMessageId = `crm-call-mail-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

  console.log("\n=======================================================");
  console.log("📞 [EMAIL SERVICE] OUTGOING CRM CALL NOTIFICATION");
  console.log("=======================================================");
  console.log(`[EMAIL SERVICE] Timestamp   : ${timestamp}`);
  console.log(`[EMAIL SERVICE] Message ID  : ${simulatedMessageId}`);
  console.log(`[EMAIL SERVICE] To          : ${payload.to} (${payload.recipientName || "Call Owner"})`);
  console.log(`[EMAIL SERVICE] Subject     : ${payload.subject}`);
  console.log(`[EMAIL SERVICE] Call Subject: "${payload.callSubject}"`);
  console.log(`[EMAIL SERVICE] Call Type   : ${payload.callType}`);
  console.log(`[EMAIL SERVICE] Start Time  : ${payload.callStartTime}`);
  console.log(`[EMAIL SERVICE] Owner       : ${payload.callOwnerName}`);
  console.log(`[EMAIL SERVICE] Call For    : ${payload.callFor} ${payload.relatedRecordName ? `(${payload.relatedRecordName})` : ""}`);
  if (payload.reminder) {
    console.log(`[EMAIL SERVICE] Reminder    : ${payload.reminder}`);
  }
  if (payload.notes) {
    console.log(`[EMAIL SERVICE] Notes       : ${payload.notes}`);
  }
  console.log("=======================================================\n");

  return {
    success: true,
    messageId: simulatedMessageId,
    timestamp,
    recipient: payload.to,
    subject: payload.subject,
  };
}
