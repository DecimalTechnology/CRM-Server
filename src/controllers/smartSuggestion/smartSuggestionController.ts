import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { BadRequestError, NotFoundError, UnAuthorizedError } from "../../constants/customErrors.js";

// Models
import Task from "../../models/taskModel.js";
import Meeting from "../../models/meetingModel.js";
import Call from "../../models/callModel.js";
import DailyTask135, { DailyDay135Review } from "../../models/dailyTask135Model.js";
import Lead from "../../models/leadModel.js";
import Deal from "../../models/dealModel.js";
import SalesTarget from "../../models/salesTargetModel.js";
import Admin from "../../models/adminModel.js";
import SmartSuggestionSnooze, { SuggestionSourceModule } from "../../models/smartSuggestionSnoozeModel.js";

export type SuggestionPriority = "Critical" | "High" | "Medium" | "Low";
export type SuggestionTimeframe = "overdue" | "today" | "upcoming";

export interface ISmartSuggestion {
  id: string; // unique key: `${sourceModule}_${recordId}`
  recordId: string;
  sourceModule: SuggestionSourceModule;
  sourceModuleName: string;
  title: string;
  description: string;
  reason: string;
  priority: SuggestionPriority;
  priorityScore: number;
  entityName?: string | undefined;
  dueDate?: string | null | undefined;
  overdueDuration?: string | null | undefined;
  timeframe: SuggestionTimeframe;
  recommendedAction: string;
  primaryActionLabel: string;
  targetUrl: string;
  dealValue?: number | undefined;
  currency?: string | undefined;
  isSnoozed: boolean;
  snoozedUntil?: string | null | undefined;
  isDismissed: boolean;
  assignedTo?: { id: string; name: string } | undefined;
  completionPercentage?: number | undefined;
}

export interface IProductivityInsights {
  activitiesCompletedToday: number;
  activitiesRemainingToday: number;
  overdueActivitiesCount: number;
  daily135CompletionPercentage: number;
  upcomingMeetingsCount: number;
  pendingFollowupsCount: number;
}

export interface ITimelineItem {
  id: string;
  sourceModule: SuggestionSourceModule;
  title: string;
  timeStr: string;
  group: "today" | "tomorrow" | "this_week";
  priority: SuggestionPriority;
  targetUrl: string;
  entityName?: string;
}

// Helper: format duration string
const formatOverdueDuration = (diffMs: number): string => {
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  if (diffHours < 24) {
    return `${Math.max(1, diffHours)}h overdue`;
  }
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d overdue`;
};

// Helper: Date range helpers
const getTodayDateString = (d: Date = new Date()): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * GET /api/v1/smart-suggestions
 * Query params:
 *   - timeframe: "all" | "critical" | "overdue" | "today" | "upcoming" | "snoozed"
 *   - sourceModule: "all" | "task" | "meeting" | "call" | "daily_task_135" | "lead" | "deal" | "sales_target"
 *   - viewMode: "my" | "team" (Super admin only)
 *   - userId: optional admin ID to filter
 *   - search: string search filter
 */
export const getSmartSuggestions = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const currentAdmin = req.admin;
    const isSuperAdmin = currentAdmin.role === "super_admin";

    const {
      timeframe = "all",
      sourceModule = "all",
      viewMode = "my",
      userId,
      search,
    } = req.query as Record<string, string>;

    // Determine target users to filter for
    let filterUserIds: mongoose.Types.ObjectId[] = [];
    if (isSuperAdmin && viewMode === "team") {
      if (userId && mongoose.Types.ObjectId.isValid(userId)) {
        filterUserIds = [new mongoose.Types.ObjectId(userId)];
      } else {
        // null / empty means all company team members
        filterUserIds = [];
      }
    } else {
      filterUserIds = [currentAdmin._id as mongoose.Types.ObjectId];
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const tomorrowStart = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000);
    const tomorrowEnd = new Date(endOfToday.getTime() + 24 * 60 * 60 * 1000);
    const endOfWeek = new Date(startOfToday.getTime() + 7 * 24 * 60 * 60 * 1000);
    const todayStr = getTodayDateString(now);

    // Fetch active snooze and dismissal records for the current logged-in user
    const snoozes = await SmartSuggestionSnooze.find({
      user: currentAdmin._id,
    });

    const activeSnoozeMap = new Map<string, Date>();
    const dismissedMap = new Map<string, boolean>();

    snoozes.forEach((s) => {
      const key = `${s.sourceModule}_${s.recordId}`;
      if (s.isDismissed) {
        dismissedMap.set(key, true);
      } else if (s.snoozedUntil && new Date(s.snoozedUntil) > now) {
        activeSnoozeMap.set(key, new Date(s.snoozedUntil));
      }
    });

    const suggestions: ISmartSuggestion[] = [];
    const timelineItems: ITimelineItem[] = [];

    let completedTodayCount = 0;
    let pendingFollowupsCount = 0;
    let upcomingMeetingsCount = 0;

    // Helper: user filter builder
    const userMatch = (field: string) => {
      if (filterUserIds.length === 1) {
        return { [field]: filterUserIds[0] };
      }
      return {};
    };

    // =========================================================================
    // 1. TASKS & FOLLOW-UPS
    // =========================================================================
    const taskQuery: any = {
      ...userMatch("assignedTo"),
      status: { $nin: ["Completed", "Rejected"] },
    };

    const tasks = await Task.find(taskQuery)
      .populate("assignedTo", "name email")
      .sort({ dueAt: 1 })
      .lean();

    // Also count completed tasks today for insights
    const completedTasksToday = await Task.countDocuments({
      ...userMatch("assignedTo"),
      status: "Completed",
      completedAt: { $gte: startOfToday, $lte: endOfToday },
    });
    completedTodayCount += completedTasksToday;

    tasks.forEach((task: any) => {
      const due = task.dueAt ? new Date(task.dueAt) : null;
      if (!due) return;

      const isOverdue = due < now;
      const isToday = due >= startOfToday && due <= endOfToday;
      const isUpcoming = due > endOfToday && due <= endOfWeek;

      if (!isOverdue && !isToday && !isUpcoming) return;

      const key = `task_${task._id}`;
      const isSnoozed = activeSnoozeMap.has(key);
      const isDismissed = dismissedMap.has(key);

      let priority: SuggestionPriority = "Medium";
      let priorityScore = 60;
      let timeframeVal: SuggestionTimeframe = "upcoming";
      let overdueDuration: string | null = null;
      let reason = `Task due on ${due.toLocaleDateString()}`;

      if (isOverdue) {
        timeframeVal = "overdue";
        const diffMs = now.getTime() - due.getTime();
        overdueDuration = formatOverdueDuration(diffMs);
        if (task.priority === "High" || diffMs > 48 * 60 * 60 * 1000) {
          priority = "Critical";
          priorityScore = 95;
          reason = `Critical: Overdue by ${overdueDuration}`;
        } else {
          priority = "High";
          priorityScore = 88;
          reason = `Task is ${overdueDuration}`;
        }
      } else if (isToday) {
        timeframeVal = "today";
        if (task.priority === "High") {
          priority = "High";
          priorityScore = 85;
          reason = "High priority task due today";
        } else {
          priority = "Medium";
          priorityScore = 75;
          reason = "Scheduled task due before end of day";
        }
      } else {
        timeframeVal = "upcoming";
        priority = task.priority === "High" ? "High" : "Medium";
        priorityScore = task.priority === "High" ? 65 : 50;
      }

      if (task.taskType === "Follow-up") {
        pendingFollowupsCount++;
      }

      // Add to timeline
      if (!isDismissed) {
        let group: "today" | "tomorrow" | "this_week" = "today";
        if (due >= tomorrowStart && due <= tomorrowEnd) group = "tomorrow";
        else if (due > tomorrowEnd) group = "this_week";

        timelineItems.push({
          id: key,
          sourceModule: "task",
          title: task.title,
          timeStr: due.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          group,
          priority,
          targetUrl: `/tasks`,
          entityName: task.contactName || undefined,
        });
      }

      suggestions.push({
        id: key,
        recordId: String(task._id),
        sourceModule: "task",
        sourceModuleName: "Tasks & Follow-ups",
        title: task.title,
        description: task.description || "Review and update this assigned CRM task.",
        reason,
        priority,
        priorityScore,
        entityName: task.contactName || undefined,
        dueDate: due.toISOString(),
        overdueDuration,
        timeframe: timeframeVal,
        recommendedAction: isOverdue
          ? "Complete task immediately or update due date with follow-up notes."
          : "Work on deliverables and mark task complete.",
        primaryActionLabel: "View Task",
        targetUrl: `/tasks`,
        isSnoozed,
        snoozedUntil: isSnoozed ? activeSnoozeMap.get(key)!.toISOString() : null,
        isDismissed,
        assignedTo: task.assignedTo
          ? { id: String(task.assignedTo._id), name: task.assignedTo.name }
          : undefined,
      });
    });

    // =========================================================================
    // 2. MEETINGS
    // =========================================================================
    const meetingQuery: any = {
      ...userMatch("host"),
      status: "Scheduled",
    };

    const meetings = await Meeting.find(meetingQuery)
      .sort({ from: 1 })
      .lean();

    const completedMeetingsToday = await Meeting.countDocuments({
      ...userMatch("host"),
      status: "Completed",
      updatedAt: { $gte: startOfToday, $lte: endOfToday },
    });
    completedTodayCount += completedMeetingsToday;

    meetings.forEach((meeting: any) => {
      const from = new Date(meeting.from);
      const to = new Date(meeting.to);

      const isOverdue = to < now; // Meeting end time has passed but status still Scheduled
      const isToday = from >= startOfToday && from <= endOfToday;
      const isUpcoming = from > endOfToday && from <= endOfWeek;

      if (!isOverdue && !isToday && !isUpcoming) return;

      const key = `meeting_${meeting._id}`;
      const isSnoozed = activeSnoozeMap.has(key);
      const isDismissed = dismissedMap.has(key);

      let priority: SuggestionPriority = "Medium";
      let priorityScore = 70;
      let timeframeVal: SuggestionTimeframe = "upcoming";
      let overdueDuration: string | null = null;
      let reason = `Meeting on ${from.toLocaleDateString()}`;

      // Starting within 60 minutes
      const msUntilStart = from.getTime() - now.getTime();
      const isWithin60Mins = msUntilStart > 0 && msUntilStart <= 60 * 60 * 1000;

      if (isOverdue) {
        timeframeVal = "overdue";
        const diffMs = now.getTime() - to.getTime();
        overdueDuration = formatOverdueDuration(diffMs);
        priority = "Critical";
        priorityScore = 96;
        reason = `Meeting ended ${overdueDuration} — outcome & notes required`;
      } else if (isWithin60Mins) {
        timeframeVal = "today";
        priority = "Critical";
        priorityScore = 98;
        const minsLeft = Math.max(1, Math.round(msUntilStart / 60000));
        reason = `Meeting starts in ${minsLeft} minutes!`;
      } else if (isToday) {
        timeframeVal = "today";
        priority = "High";
        priorityScore = 84;
        reason = `Scheduled for ${from.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} today`;
      } else {
        timeframeVal = "upcoming";
        priority = "Medium";
        priorityScore = 60;
      }

      if (isToday || isUpcoming) {
        upcomingMeetingsCount++;
      }

      // Add to timeline
      if (!isDismissed) {
        let group: "today" | "tomorrow" | "this_week" = "today";
        if (from >= tomorrowStart && from <= tomorrowEnd) group = "tomorrow";
        else if (from > tomorrowEnd) group = "this_week";

        timelineItems.push({
          id: key,
          sourceModule: "meeting",
          title: meeting.title,
          timeStr: from.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          group,
          priority,
          targetUrl: `/meetings`,
          entityName: meeting.relatedName || meeting.location || undefined,
        });
      }

      suggestions.push({
        id: key,
        recordId: String(meeting._id),
        sourceModule: "meeting",
        sourceModuleName: "Meetings",
        title: meeting.title,
        description: meeting.description || `Meeting with ${meeting.relatedName || "client"} at ${meeting.location || "conference link"}.`,
        reason,
        priority,
        priorityScore,
        entityName: meeting.relatedName || undefined,
        dueDate: from.toISOString(),
        overdueDuration,
        timeframe: timeframeVal,
        recommendedAction: isOverdue
          ? "Update meeting outcome notes and mark as completed."
          : isWithin60Mins
          ? "Prepare notes and join the meeting."
          : "Review agenda and participants before meeting.",
        primaryActionLabel: isOverdue ? "Update Outcome" : "View Meeting",
        targetUrl: `/meetings`,
        isSnoozed,
        snoozedUntil: isSnoozed ? activeSnoozeMap.get(key)!.toISOString() : null,
        isDismissed,
      });
    });

    // =========================================================================
    // 3. CALLS
    // =========================================================================
    const callQuery: any = {
      ...userMatch("callOwner"),
      callStatus: "Scheduled",
    };

    const calls = await Call.find(callQuery)
      .sort({ callStartTime: 1 })
      .lean();

    const completedCallsToday = await Call.countDocuments({
      ...userMatch("callOwner"),
      callStatus: "Completed",
      updatedAt: { $gte: startOfToday, $lte: endOfToday },
    });
    completedTodayCount += completedCallsToday;

    calls.forEach((call: any) => {
      const callTime = new Date(call.callStartTime);

      const isOverdue = callTime < now;
      const isToday = callTime >= startOfToday && callTime <= endOfToday;
      const isUpcoming = callTime > endOfToday && callTime <= endOfWeek;

      if (!isOverdue && !isToday && !isUpcoming) return;

      const key = `call_${call._id}`;
      const isSnoozed = activeSnoozeMap.has(key);
      const isDismissed = dismissedMap.has(key);

      let priority: SuggestionPriority = "Medium";
      let priorityScore = 65;
      let timeframeVal: SuggestionTimeframe = "upcoming";
      let overdueDuration: string | null = null;
      let reason = `Call scheduled on ${callTime.toLocaleDateString()}`;

      if (isOverdue) {
        timeframeVal = "overdue";
        const diffMs = now.getTime() - callTime.getTime();
        overdueDuration = formatOverdueDuration(diffMs);
        priority = "High";
        priorityScore = 90;
        reason = `Scheduled call overdue by ${overdueDuration}`;
      } else if (isToday) {
        timeframeVal = "today";
        priority = "High";
        priorityScore = 80;
        reason = `Call scheduled for ${callTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} today`;
      } else {
        timeframeVal = "upcoming";
        priority = "Medium";
        priorityScore = 55;
      }

      // Add to timeline
      if (!isDismissed) {
        let group: "today" | "tomorrow" | "this_week" = "today";
        if (callTime >= tomorrowStart && callTime <= tomorrowEnd) group = "tomorrow";
        else if (callTime > tomorrowEnd) group = "this_week";

        timelineItems.push({
          id: key,
          sourceModule: "call",
          title: call.subject || `Call with ${call.relatedName || "client"}`,
          timeStr: callTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          group,
          priority,
          targetUrl: `/calls`,
          entityName: call.relatedName || undefined,
        });
      }

      suggestions.push({
        id: key,
        recordId: String(call._id),
        sourceModule: "call",
        sourceModuleName: "Calls",
        title: call.subject || `Call with ${call.relatedName || "lead"}`,
        description: call.notes || `${call.callType} call regarding ${call.callPurpose || "follow-up"}.`,
        reason,
        priority,
        priorityScore,
        entityName: call.relatedName || undefined,
        dueDate: callTime.toISOString(),
        overdueDuration,
        timeframe: timeframeVal,
        recommendedAction: isOverdue
          ? "Dial the client or update call logs with callback notes."
          : "Prepare call talking points and connect with client.",
        primaryActionLabel: "Log Call",
        targetUrl: `/calls`,
        isSnoozed,
        snoozedUntil: isSnoozed ? activeSnoozeMap.get(key)!.toISOString() : null,
        isDismissed,
      });
    });

    // =========================================================================
    // 4. 1-3-5 DAILY TASK MANAGEMENT
    // =========================================================================
    const daily135Query: any = {
      ...userMatch("user"),
      date: todayStr,
    };

    const dailyTasksToday = await DailyTask135.find(daily135Query).lean();

    const todayDayReview = await DailyDay135Review.findOne({
      ...userMatch("user"),
      date: todayStr,
    }).lean();

    const isDayStarted = Boolean(todayDayReview?.startedAt);
    const isDayClosed = todayDayReview?.dayReviewStatus === "Closed";

    const completedDailyTasksToday = dailyTasksToday.filter(
      (t) => t.completed || t.progressPercentage === 100
    ).length;
    completedTodayCount += completedDailyTasksToday;

    const dailyCompletionPct =
      dailyTasksToday.length > 0
        ? Math.round((completedDailyTasksToday / dailyTasksToday.length) * 100)
        : 0;

    // Check 1: Day not started
    if (!isDayStarted && !isDayClosed && dailyTasksToday.length > 0) {
      const key = `daily_task_135_not_started_${todayStr}`;
      const isSnoozed = activeSnoozeMap.has(key);
      const isDismissed = dismissedMap.has(key);

      suggestions.push({
        id: key,
        recordId: `plan_${todayStr}`,
        sourceModule: "daily_task_135",
        sourceModuleName: "1-3-5 Daily Tasks",
        title: "1-3-5 Daily Plan Not Started",
        description: `You have ${dailyTasksToday.length} planned daily tasks. Click 'Start My Day' at the bottom of the planner to begin tracking.`,
        reason: "Daily plan created but day session is not officially started",
        priority: "High",
        priorityScore: 86,
        timeframe: "today",
        recommendedAction: "Open the 1-3-5 Planner and click Start My Day.",
        primaryActionLabel: "Start My Day",
        targetUrl: `/task-management?date=${todayStr}`,
        isSnoozed,
        snoozedUntil: isSnoozed ? activeSnoozeMap.get(key)!.toISOString() : null,
        isDismissed,
        completionPercentage: dailyCompletionPct,
      });
    }

    // Check 2: Major & Medium tasks pending
    dailyTasksToday.forEach((dt: any) => {
      const isComplete = dt.completed || dt.progressPercentage === 100;
      if (isComplete) return;

      const key = `daily_task_135_${dt._id}`;
      const isSnoozed = activeSnoozeMap.has(key);
      const isDismissed = dismissedMap.has(key);

      let priority: SuggestionPriority = "Medium";
      let priorityScore = 72;
      let reason = `1-3-5 ${dt.priority} task is currently ${dt.progressPercentage || 0}% completed`;

      if (dt.priority === "major") {
        priority = "Critical";
        priorityScore = 93;
        reason = "Your #1 Major Goal is still incomplete for today";
      } else if (dt.isCarriedForward) {
        priority = "High";
        priorityScore = 84;
        reason = `Carried over from ${dt.carriedForwardFrom || "yesterday"} (${dt.progressPercentage}% done)`;
      } else if (dt.priority === "medium") {
        priority = "High";
        priorityScore = 78;
      } else {
        priority = "Low";
        priorityScore = 48;
      }

      suggestions.push({
        id: key,
        recordId: String(dt._id),
        sourceModule: "daily_task_135",
        sourceModuleName: "1-3-5 Daily Tasks",
        title: `${dt.priority.toUpperCase()}: ${dt.title}`,
        description: dt.description || `Incomplete ${dt.priority} priority objective in your daily 1-3-5 plan.`,
        reason,
        priority,
        priorityScore,
        dueDate: endOfToday.toISOString(),
        timeframe: "today",
        recommendedAction: dt.priority === "major"
          ? "Focus on finishing this critical objective before branching into secondary work."
          : "Work on this task and update progress in the 1-3-5 module.",
        primaryActionLabel: "Continue 1-3-5 Plan",
        targetUrl: `/task-management?date=${todayStr}`,
        completionPercentage: dt.progressPercentage || 0,
        isSnoozed,
        snoozedUntil: isSnoozed ? activeSnoozeMap.get(key)!.toISOString() : null,
        isDismissed,
      });
    });

    // Check 3: Evening Review not completed
    const currentHour = now.getHours();
    if (isDayStarted && !isDayClosed && currentHour >= 17) {
      const key = `daily_task_135_review_${todayStr}`;
      const isSnoozed = activeSnoozeMap.has(key);
      const isDismissed = dismissedMap.has(key);

      suggestions.push({
        id: key,
        recordId: `review_${todayStr}`,
        sourceModule: "daily_task_135",
        sourceModuleName: "1-3-5 Daily Tasks",
        title: "Review & Close My Day Reminder",
        description: "It is end of day. Review your incomplete tasks, update completion percentages, and carry forward unfinished work to tomorrow.",
        reason: "Daily review pending before wrapping up your day",
        priority: "High",
        priorityScore: 82,
        timeframe: "today",
        recommendedAction: "Click Review & Close My Day to finalize today's productivity score.",
        primaryActionLabel: "Review & Close Day",
        targetUrl: `/task-management?date=${todayStr}`,
        isSnoozed,
        snoozedUntil: isSnoozed ? activeSnoozeMap.get(key)!.toISOString() : null,
        isDismissed,
      });
    }

    // =========================================================================
    // 5. LEADS REQUIRING FOLLOW-UP & UNCONTACTED LEADS
    // =========================================================================
    const leadQuery: any = {
      ...userMatch("leadOwner"),
      leadStatus: { $nin: ["Closed Deal", "Lost Lead", "Junk Lead", "Not Qualified"] },
    };

    const leads = await Lead.find(leadQuery)
      .populate("leadOwner", "name email")
      .sort({ nextFollowupDate: 1, createdAt: -1 })
      .lean();

    leads.forEach((lead: any) => {
      const leadFullName = `${lead.firstName} ${lead.lastName || ""}`.trim();
      const nextFollowup = lead.nextFollowupDate ? new Date(lead.nextFollowupDate) : null;

      // Condition 1: Next follow-up is overdue or today
      if (nextFollowup) {
        const isOverdue = nextFollowup < now;
        const isToday = nextFollowup >= startOfToday && nextFollowup <= endOfToday;
        const isUpcoming = nextFollowup > endOfToday && nextFollowup <= endOfWeek;

        if (isOverdue || isToday || isUpcoming) {
          const key = `lead_followup_${lead._id}`;
          const isSnoozed = activeSnoozeMap.has(key);
          const isDismissed = dismissedMap.has(key);

          let priority: SuggestionPriority = "Medium";
          let priorityScore = 70;
          let timeframeVal: SuggestionTimeframe = "upcoming";
          let overdueDuration: string | null = null;
          let reason = `Lead follow-up on ${nextFollowup.toLocaleDateString()}`;

          if (isOverdue) {
            timeframeVal = "overdue";
            const diffMs = now.getTime() - nextFollowup.getTime();
            overdueDuration = formatOverdueDuration(diffMs);
            priority = "Critical";
            priorityScore = 94;
            reason = `Scheduled follow-up overdue by ${overdueDuration}`;
          } else if (isToday) {
            timeframeVal = "today";
            priority = "High";
            priorityScore = 84;
            reason = "Lead follow-up scheduled for today";
          }

          pendingFollowupsCount++;

          suggestions.push({
            id: key,
            recordId: String(lead._id),
            sourceModule: "lead",
            sourceModuleName: "Leads",
            title: `Follow-up Due: ${leadFullName}`,
            description: `Lead status is "${lead.leadStatus}" (${lead.company || lead.industry || "No company"}). Contact client to progress stage.`,
            reason,
            priority,
            priorityScore,
            entityName: leadFullName,
            dueDate: nextFollowup.toISOString(),
            overdueDuration,
            timeframe: timeframeVal,
            recommendedAction: "Call or email lead, then update next action in lead history.",
            primaryActionLabel: "View Lead",
            targetUrl: `/leads/${lead._id}`,
            isSnoozed,
            snoozedUntil: isSnoozed ? activeSnoozeMap.get(key)!.toISOString() : null,
            isDismissed,
          });
          return;
        }
      }

      // Condition 2: New uncontacted lead (>24h since creation and still "New Lead" / uncontacted)
      const createdAt = new Date(lead.createdAt);
      const hoursSinceCreated = (now.getTime() - createdAt.getTime()) / (1000 * 60 * 60);

      if (lead.leadStage === "New Lead" && hoursSinceCreated >= 24) {
        const key = `lead_new_${lead._id}`;
        const isSnoozed = activeSnoozeMap.has(key);
        const isDismissed = dismissedMap.has(key);

        suggestions.push({
          id: key,
          recordId: String(lead._id),
          sourceModule: "lead",
          sourceModuleName: "Leads",
          title: `New Uncontacted Lead: ${leadFullName}`,
          description: `Received ${Math.floor(hoursSinceCreated / 24)}d ago from ${lead.leadSource || "Website"} but has not been contacted.`,
          reason: "New inbound lead has not received first outreach",
          priority: "High",
          priorityScore: 82,
          entityName: leadFullName,
          timeframe: "today",
          recommendedAction: "Initiate first contact via call or email.",
          primaryActionLabel: "View Lead",
          targetUrl: `/leads/${lead._id}`,
          isSnoozed,
          snoozedUntil: isSnoozed ? activeSnoozeMap.get(key)!.toISOString() : null,
          isDismissed,
        });
      }
    });

    // =========================================================================
    // 6. DEALS & SALES OPPORTUNITIES
    // =========================================================================
    const dealQuery: any = {
      ...userMatch("owner"),
      stage: { $nin: ["Won", "Lost"] },
    };

    const deals = await Deal.find(dealQuery)
      .populate("owner", "name email")
      .populate("leadId", "firstName lastName company")
      .sort({ expectedCloseDate: 1 })
      .lean();

    deals.forEach((deal: any) => {
      const expClose = deal.expectedCloseDate ? new Date(deal.expectedCloseDate) : null;
      const key = `deal_${deal._id}`;
      const isSnoozed = activeSnoozeMap.has(key);
      const isDismissed = dismissedMap.has(key);

      const dealValStr = `${deal.currency || "USD"} ${deal.dealValue?.toLocaleString() || "0"}`;

      // Check 1: Deal expected close date expired
      if (expClose && expClose < now) {
        const diffMs = now.getTime() - expClose.getTime();
        const overdueDuration = formatOverdueDuration(diffMs);

        suggestions.push({
          id: key,
          recordId: String(deal._id),
          sourceModule: "deal",
          sourceModuleName: "Deals & Opportunities",
          title: `Expected Closing Overdue: ${deal.title}`,
          description: `Deal valued at ${dealValStr} in "${deal.stage}" stage was scheduled to close on ${expClose.toLocaleDateString()}.`,
          reason: `Target closing date has expired by ${overdueDuration}`,
          priority: "Critical",
          priorityScore: 97,
          dealValue: deal.dealValue,
          currency: deal.currency,
          entityName: deal.leadId ? `${deal.leadId.firstName} ${deal.leadId.lastName || ""}`.trim() : undefined,
          dueDate: expClose.toISOString(),
          overdueDuration,
          timeframe: "overdue",
          recommendedAction: "Update expected close date or move deal to Won/Lost stage.",
          primaryActionLabel: "View Deal",
          targetUrl: `/sales-forecast`,
          isSnoozed,
          snoozedUntil: isSnoozed ? activeSnoozeMap.get(key)!.toISOString() : null,
          isDismissed,
        });
        return;
      }

      // Check 2: Deal closing this week
      if (expClose && expClose >= startOfToday && expClose <= endOfWeek) {
        const isToday = expClose <= endOfToday;
        suggestions.push({
          id: key,
          recordId: String(deal._id),
          sourceModule: "deal",
          sourceModuleName: "Deals & Opportunities",
          title: `Deal Approaching Close Date: ${deal.title}`,
          description: `Valued at ${dealValStr} (${deal.probability || 0}% probability). Finalize contract terms.`,
          reason: isToday ? "Expected close date is TODAY" : `Target close date in ${Math.ceil((expClose.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))} days`,
          priority: isToday ? "Critical" : "High",
          priorityScore: isToday ? 95 : 83,
          dealValue: deal.dealValue,
          currency: deal.currency,
          entityName: deal.leadId ? `${deal.leadId.firstName} ${deal.leadId.lastName || ""}`.trim() : undefined,
          dueDate: expClose.toISOString(),
          timeframe: isToday ? "today" : "upcoming",
          recommendedAction: "Engage decision maker to accelerate contract signing.",
          primaryActionLabel: "View Deal",
          targetUrl: `/sales-forecast`,
          isSnoozed,
          snoozedUntil: isSnoozed ? activeSnoozeMap.get(key)!.toISOString() : null,
          isDismissed,
        });
        return;
      }

      // Check 3: Inactive Deal (>7 days without update)
      const updatedAt = new Date(deal.updatedAt);
      const daysInactive = (now.getTime() - updatedAt.getTime()) / (1000 * 60 * 60 * 24);

      if (daysInactive >= 7) {
        suggestions.push({
          id: key,
          recordId: String(deal._id),
          sourceModule: "deal",
          sourceModuleName: "Deals & Opportunities",
          title: `Inactive Deal Follow-up: ${deal.title}`,
          description: `No recorded activity on this ${dealValStr} deal in "${deal.stage}" stage for ${Math.floor(daysInactive)} days.`,
          reason: `No activity for over ${Math.floor(daysInactive)} days`,
          priority: "High",
          priorityScore: 81,
          dealValue: deal.dealValue,
          currency: deal.currency,
          entityName: deal.leadId ? `${deal.leadId.firstName} ${deal.leadId.lastName || ""}`.trim() : undefined,
          timeframe: "today",
          recommendedAction: "Send check-in email or arrange a call to reactivate dialogue.",
          primaryActionLabel: "View Deal",
          targetUrl: `/sales-forecast`,
          isSnoozed,
          snoozedUntil: isSnoozed ? activeSnoozeMap.get(key)!.toISOString() : null,
          isDismissed,
        });
      }
    });

    // =========================================================================
    // 7. SALES TARGETS (Progress & Shortfall)
    // =========================================================================
    const activeTarget = await SalesTarget.findOne({
      periodStart: { $lte: now },
      periodEnd: { $gte: now },
    }).lean();

    if (activeTarget) {
      // Calculate won revenue in this period
      const wonDealsInPeriod = await Deal.find({
        stage: "Won",
        actualClosedDate: { $gte: activeTarget.periodStart, $lte: activeTarget.periodEnd },
      }).lean();

      const wonTotal = wonDealsInPeriod.reduce((acc, d) => acc + (d.dealValue || 0), 0);
      const targetAmount = activeTarget.targetAmount || 1;
      const progressPct = Math.round((wonTotal / targetAmount) * 100);

      const periodEnd = new Date(activeTarget.periodEnd);
      const daysRemaining = Math.max(0, Math.ceil((periodEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));

      if (daysRemaining <= 10 && progressPct < 80) {
        const key = `sales_target_${activeTarget._id}`;
        const isSnoozed = activeSnoozeMap.has(key);
        const isDismissed = dismissedMap.has(key);

        suggestions.push({
          id: key,
          recordId: String(activeTarget._id),
          sourceModule: "sales_target",
          sourceModuleName: "Sales Targets",
          title: `Monthly Sales Target Alert (${progressPct}% Achieved)`,
          description: `Only ${daysRemaining} days left in current target period. Shortfall of $${Math.max(0, targetAmount - wonTotal).toLocaleString()} to reach target.`,
          reason: `Pace behind target with ${daysRemaining} days remaining`,
          priority: "High",
          priorityScore: 87,
          timeframe: "today",
          completionPercentage: progressPct,
          recommendedAction: "Focus on closing hot deals in negotiation stage this week.",
          primaryActionLabel: "View Targets",
          targetUrl: `/sales-forecast`,
          isSnoozed,
          snoozedUntil: isSnoozed ? activeSnoozeMap.get(key)!.toISOString() : null,
          isDismissed,
        });
      }
    }

    // =========================================================================
    // SORTING & SUMMARY CALCULATIONS
    // =========================================================================
    // Sort all by priorityScore descending
    suggestions.sort((a, b) => b.priorityScore - a.priorityScore);

    // Filter out dismissed items
    const nonDismissedSuggestions = suggestions.filter((s) => !s.isDismissed);
    const activeNonSnoozedSuggestions = nonDismissedSuggestions.filter((s) => !s.isSnoozed);

    // Calculate Top 3 Priorities Today
    const top3Priorities = activeNonSnoozedSuggestions.slice(0, 3);

    // Summary Counts
    const summary = {
      total: activeNonSnoozedSuggestions.length,
      immediateAttention: activeNonSnoozedSuggestions.filter((s) => s.priority === "Critical").length,
      overdue: activeNonSnoozedSuggestions.filter((s) => s.timeframe === "overdue").length,
      today: activeNonSnoozedSuggestions.filter((s) => s.timeframe === "today").length,
      upcoming: activeNonSnoozedSuggestions.filter((s) => s.timeframe === "upcoming").length,
      salesOpportunities: activeNonSnoozedSuggestions.filter(
        (s) => s.sourceModule === "deal" || s.sourceModule === "sales_target"
      ).length,
      dailyTaskProgress: dailyCompletionPct,
      snoozedCount: nonDismissedSuggestions.filter((s) => s.isSnoozed).length,
    };

    // Productivity Insights Object
    const productivityInsights: IProductivityInsights = {
      activitiesCompletedToday: completedTodayCount,
      activitiesRemainingToday: activeNonSnoozedSuggestions.filter((s) => s.timeframe === "today").length,
      overdueActivitiesCount: summary.overdue,
      daily135CompletionPercentage: dailyCompletionPct,
      upcomingMeetingsCount,
      pendingFollowupsCount,
    };

    // Filter suggestions based on query params
    let filteredSuggestions = nonDismissedSuggestions;

    if (timeframe === "snoozed") {
      filteredSuggestions = nonDismissedSuggestions.filter((s) => s.isSnoozed);
    } else {
      // By default, exclude snoozed items
      filteredSuggestions = activeNonSnoozedSuggestions;

      if (timeframe === "critical") {
        filteredSuggestions = filteredSuggestions.filter((s) => s.priority === "Critical");
      } else if (timeframe === "overdue") {
        filteredSuggestions = filteredSuggestions.filter((s) => s.timeframe === "overdue");
      } else if (timeframe === "today") {
        filteredSuggestions = filteredSuggestions.filter((s) => s.timeframe === "today");
      } else if (timeframe === "upcoming") {
        filteredSuggestions = filteredSuggestions.filter((s) => s.timeframe === "upcoming");
      }
    }

    if (sourceModule !== "all") {
      filteredSuggestions = filteredSuggestions.filter((s) => s.sourceModule === sourceModule);
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      filteredSuggestions = filteredSuggestions.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.reason.toLowerCase().includes(q) ||
          (s.entityName && s.entityName.toLowerCase().includes(q))
      );
    }

    // Sort timeline items by time
    timelineItems.sort((a, b) => a.timeStr.localeCompare(b.timeStr));

    res.status(200).json({
      success: true,
      lastAnalysedAt: now.toISOString(),
      user: {
        id: String(currentAdmin._id),
        name: currentAdmin.name,
        role: currentAdmin.role,
      },
      summary,
      top3Priorities,
      productivityInsights,
      timelineItems,
      suggestions: filteredSuggestions,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/smart-suggestions/count
 * Lightweight endpoint for dynamic sidebar notification badge
 */
export const getSmartSuggestionsCount = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const currentAdmin = req.admin;
    const isSuperAdmin = currentAdmin.role === "super_admin";
    const { viewMode = "my", userId } = req.query as Record<string, string>;

    let filterUserId: mongoose.Types.ObjectId | null = currentAdmin._id as mongoose.Types.ObjectId;
    if (isSuperAdmin && viewMode === "team") {
      if (userId && mongoose.Types.ObjectId.isValid(userId)) {
        filterUserId = new mongoose.Types.ObjectId(userId);
      } else {
        filterUserId = null; // all team members
      }
    }

    const buildUserQuery = (fieldName: string) => {
      if (filterUserId) {
        return { [fieldName]: filterUserId };
      }
      return {};
    };

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const todayStr = getTodayDateString(now);

    // Active snoozes & dismissals
    const snoozes = await SmartSuggestionSnooze.find({
      user: currentAdmin._id,
    }).lean();

    const excludedIds = new Set<string>();
    snoozes.forEach((s) => {
      if (s.isDismissed || (s.snoozedUntil && new Date(s.snoozedUntil) > now)) {
        excludedIds.add(`${s.sourceModule}_${s.recordId}`);
      }
    });

    let count = 0;
    let criticalCount = 0;
    let overdueCount = 0;

    // 1. Tasks
    const tasks = await Task.find({
      ...buildUserQuery("assignedTo"),
      status: { $nin: ["Completed", "Rejected"] },
      dueAt: { $lte: endOfToday },
    }).lean();

    tasks.forEach((t) => {
      if (!excludedIds.has(`task_${t._id}`)) {
        count++;
        if (new Date(t.dueAt) < now) {
          overdueCount++;
          if (t.priority === "High") criticalCount++;
        }
      }
    });

    // 2. Meetings today or overdue
    const meetings = await Meeting.find({
      ...buildUserQuery("host"),
      status: "Scheduled",
      from: { $lte: endOfToday },
    }).lean();

    meetings.forEach((m) => {
      if (!excludedIds.has(`meeting_${m._id}`)) {
        count++;
        if (new Date(m.to) < now) overdueCount++;
      }
    });

    // 3. Calls today or overdue
    const calls = await Call.find({
      ...buildUserQuery("callOwner"),
      callStatus: "Scheduled",
      callStartTime: { $lte: endOfToday },
    }).lean();

    calls.forEach((c) => {
      if (!excludedIds.has(`call_${c._id}`)) {
        count++;
        if (new Date(c.callStartTime) < now) overdueCount++;
      }
    });

    // 4. 1-3-5 daily tasks today
    const daily135Tasks = await DailyTask135.find({
      ...buildUserQuery("user"),
      date: todayStr,
      completed: false,
      progressPercentage: { $lt: 100 },
    }).lean();

    daily135Tasks.forEach((dt) => {
      if (!excludedIds.has(`daily_task_135_${dt._id}`)) {
        count++;
        if (dt.priority === "major") criticalCount++;
      }
    });

    // 5. Leads with followup today or overdue
    const leads = await Lead.find({
      ...buildUserQuery("leadOwner"),
      leadStatus: { $nin: ["Closed Deal", "Lost Lead", "Junk Lead", "Not Qualified"] },
      nextFollowupDate: { $lte: endOfToday },
    }).lean();

    leads.forEach((l) => {
      if (!excludedIds.has(`lead_followup_${l._id}`)) {
        count++;
        if (l.nextFollowupDate && new Date(l.nextFollowupDate) < now) overdueCount++;
      }
    });

    // 6. Deals expired or closing today
    const deals = await Deal.find({
      ...buildUserQuery("owner"),
      stage: { $nin: ["Won", "Lost"] },
      expectedCloseDate: { $lte: endOfToday },
    }).lean();

    deals.forEach((d) => {
      if (!excludedIds.has(`deal_${d._id}`)) {
        count++;
        if (d.expectedCloseDate && new Date(d.expectedCloseDate) < now) {
          overdueCount++;
          criticalCount++;
        }
      }
    });

    res.status(200).json({
      success: true,
      count,
      criticalCount,
      overdueCount,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/smart-suggestions/snooze
 * Body: { sourceModule, recordId, duration: "30_mins" | "1_hour" | "3_hours" | "tomorrow" | "custom", customDate?: string }
 */
export const snoozeSuggestion = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const { sourceModule, recordId, duration, customDate } = req.body;

    if (!sourceModule || !recordId || !duration) {
      throw new BadRequestError("sourceModule, recordId, and duration are required");
    }

    const now = new Date();
    let snoozedUntil: Date;

    switch (duration) {
      case "30_mins":
        snoozedUntil = new Date(now.getTime() + 30 * 60 * 1000);
        break;
      case "1_hour":
        snoozedUntil = new Date(now.getTime() + 60 * 60 * 1000);
        break;
      case "3_hours":
        snoozedUntil = new Date(now.getTime() + 3 * 60 * 60 * 1000);
        break;
      case "tomorrow":
        snoozedUntil = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0, 0); // 9:00 AM tomorrow
        break;
      case "custom":
        if (!customDate || isNaN(new Date(customDate).getTime())) {
          throw new BadRequestError("Valid customDate is required when duration is custom");
        }
        snoozedUntil = new Date(customDate);
        break;
      default:
        snoozedUntil = new Date(now.getTime() + 60 * 60 * 1000);
    }

    const snooze = await SmartSuggestionSnooze.findOneAndUpdate(
      {
        user: req.admin._id,
        sourceModule,
        recordId,
      },
      {
        snoozedUntil,
        isDismissed: false,
        dismissedAt: null,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.status(200).json({
      success: true,
      message: `Suggestion snoozed until ${snoozedUntil.toLocaleString()}`,
      snooze,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/smart-suggestions/unsnooze
 * Body: { sourceModule, recordId }
 */
export const unsnoozeSuggestion = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const { sourceModule, recordId } = req.body;

    if (!sourceModule || !recordId) {
      throw new BadRequestError("sourceModule and recordId are required");
    }

    await SmartSuggestionSnooze.findOneAndDelete({
      user: req.admin._id,
      sourceModule,
      recordId,
    });

    res.status(200).json({
      success: true,
      message: "Suggestion unsnoozed successfully",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/smart-suggestions/dismiss
 * Body: { sourceModule, recordId }
 */
export const dismissSuggestion = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const { sourceModule, recordId } = req.body;

    if (!sourceModule || !recordId) {
      throw new BadRequestError("sourceModule and recordId are required");
    }

    const snooze = await SmartSuggestionSnooze.findOneAndUpdate(
      {
        user: req.admin._id,
        sourceModule,
        recordId,
      },
      {
        isDismissed: true,
        dismissedAt: new Date(),
        snoozedUntil: null,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.status(200).json({
      success: true,
      message: "Suggestion dismissed",
      snooze,
    });
  } catch (error) {
    next(error);
  }
};
