import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import Meeting, { type IMeeting } from "../../models/meetingModel.js";
import Admin from "../../models/adminModel.js";
import Lead from "../../models/leadModel.js";
import Contact from "../../models/contactModel.js";
import Deal from "../../models/dealModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";
import {
  MEETING_STATUSES,
  type MeetingStatus,
} from "../../constants/meetingConstants.js";
import { sendMeetingScheduledEmail } from "../../utils/emailService.js";

/**
 * Format a Meeting document for client response with populated host and related record
 */
export const formatMeetingForClient = async (meeting: any) => {
  const obj = meeting.toObject ? meeting.toObject() : { ...meeting };

  let hostInfo: any = null;
  if (obj.host && mongoose.Types.ObjectId.isValid(obj.host)) {
    const adminUser = await Admin.findById(obj.host).select("name email role");
    if (adminUser) {
      hostInfo = {
        id: adminUser._id,
        name: adminUser.name,
        email: adminUser.email,
        role: adminUser.role,
      };
      if (!obj.hostName) {
        obj.hostName = adminUser.name;
      }
    }
  }

  let relatedSummary: any = null;
  if (obj.relatedType && obj.relatedId && mongoose.Types.ObjectId.isValid(obj.relatedId)) {
    try {
      if (obj.relatedType === "Lead") {
        const ld = await Lead.findById(obj.relatedId).select(
          "firstName lastName company phoneNumber email leadStatus"
        );
        if (ld) {
          relatedSummary = {
            id: ld._id,
            name: `${ld.firstName || ""} ${ld.lastName || ""}`.trim() || "Lead",
            company: ld.company || "",
            phoneNumber: ld.phoneNumber || "",
            email: ld.email || "",
            status: ld.leadStatus,
          };
          if (!obj.relatedName) {
            obj.relatedName = relatedSummary.name;
          }
        }
      } else if (obj.relatedType === "Contact") {
        const ct = await Contact.findById(obj.relatedId).select(
          "firstName lastName company phoneNumber email designation"
        );
        if (ct) {
          relatedSummary = {
            id: ct._id,
            name: `${ct.firstName || ""} ${ct.lastName || ""}`.trim() || "Contact",
            company: ct.company || "",
            phoneNumber: ct.phoneNumber || "",
            email: ct.email || "",
            designation: ct.designation || "",
          };
          if (!obj.relatedName) {
            obj.relatedName = relatedSummary.name;
          }
        }
      } else if (obj.relatedType === "Deal") {
        const dl = await Deal.findById(obj.relatedId).select(
          "title service dealValue stage probability currency"
        );
        if (dl) {
          relatedSummary = {
            id: dl._id,
            title: dl.title,
            service: dl.service,
            dealValue: dl.dealValue,
            currency: dl.currency,
            stage: dl.stage,
          };
          if (!obj.relatedName) {
            obj.relatedName = dl.title;
          }
        }
      }
    } catch {
      relatedSummary = null;
    }
  }

  return {
    ...obj,
    id: obj._id,
    host: hostInfo || { id: obj.host, name: obj.hostName || "Host" },
    relatedSummary,
  };
};

/**
 * Create a new Meeting
 * POST /api/v1/meetings
 */
export const createMeeting = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const creatorId = req.admin?._id;
    if (!creatorId) {
      res.status(STATUS_CODES.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required to schedule a meeting",
      });
      return;
    }

    const {
      title,
      location,
      allDay,
      from,
      to,
      fromTime,
      toTime,
      host,
      participants,
      relatedType,
      relatedId,
      relatedName,
      addRelatedAsParticipant,
      repeat,
      reminder,
      description,
    } = req.body;

    if (!from || !to) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Meeting start (From) and end (To) date/time are required",
      });
      return;
    }

    const hostId = host || creatorId;
    let hostName = req.body.hostName || "";
    let hostEmail = "";

    const hostUser = await Admin.findById(hostId).select("name email");
    if (hostUser) {
      hostName = hostUser.name;
      hostEmail = hostUser.email;
    }

    // Safely cast relatedId if provided
    let validRelatedId: mongoose.Types.ObjectId | null = null;
    if (relatedId && mongoose.Types.ObjectId.isValid(String(relatedId))) {
      validRelatedId = new mongoose.Types.ObjectId(String(relatedId));
    }

    // Determine related record name if not passed
    let finalRelatedName = relatedName || "";
    if (!finalRelatedName && relatedType && validRelatedId) {
      if (relatedType === "Lead") {
        const ld = await Lead.findById(validRelatedId).select("firstName lastName");
        if (ld) {
          finalRelatedName = `${ld.firstName || ""} ${ld.lastName || ""}`.trim();
        }
      } else if (relatedType === "Contact") {
        const ct = await Contact.findById(validRelatedId).select("firstName lastName");
        if (ct) {
          finalRelatedName = `${ct.firstName || ""} ${ct.lastName || ""}`.trim();
        }
      }
    }

    // Handle participants list
    let finalParticipants: string[] = Array.isArray(participants)
      ? [...participants]
      : [];

    if (
      addRelatedAsParticipant !== false &&
      finalRelatedName &&
      !finalParticipants.includes(finalRelatedName)
    ) {
      finalParticipants.push(finalRelatedName);
    }

    const meetingTitle =
      title && title.trim().length > 0
        ? title.trim()
        : finalRelatedName
        ? `Meeting with ${finalRelatedName}`
        : "Client Meeting";

    const newMeeting = new Meeting({
      title: meetingTitle,
      location: location || "",
      allDay: Boolean(allDay),
      from: new Date(from),
      to: new Date(to),
      fromTime: fromTime || null,
      toTime: toTime || null,
      host: hostId,
      hostName,
      participants: finalParticipants,
      relatedType: relatedType || "Lead",
      relatedId: validRelatedId,
      relatedName: finalRelatedName || null,
      addRelatedAsParticipant: addRelatedAsParticipant !== false,
      repeat: repeat || "None",
      reminder: reminder || "None",
      description: description || "",
      status: "Scheduled",
      createdBy: creatorId,
    });

    await newMeeting.save();

    // Trigger console notification / reusable email dispatcher (without emailing participants per user prompt)
    if (hostEmail) {
      try {
        await sendMeetingScheduledEmail({
          to: hostEmail,
          recipientName: hostName,
          subject: `[Meeting Scheduled] ${meetingTitle}`,
          meetingTitle,
          from: new Date(from).toLocaleString(),
          toTime: new Date(to).toLocaleTimeString(),
          location: location || "Online Meeting",
          hostName,
          relatedType,
          relatedRecordName: finalRelatedName,
          reminder,
          description,
        });
      } catch (err) {
        console.warn("Could not dispatch meeting scheduled email notice:", err);
      }
    }

    const formatted = await formatMeetingForClient(newMeeting);

    res.status(STATUS_CODES.CREATED).json({
      success: true,
      message: "Meeting scheduled successfully",
      meeting: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Get all meetings with filters and pagination
 * GET /api/v1/meetings
 */
export const getAllMeetings = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const {
      status,
      host,
      relatedType,
      relatedId,
      fromDate,
      toDate,
      search,
      page = "1",
      limit = "50",
    } = req.query as Record<string, string>;

    const query: any = {};

    if (status && status !== "All") {
      query.status = status;
    }

    if (host) {
      query.host = host;
    }

    if (relatedType && relatedType !== "All") {
      query.relatedType = relatedType;
    }

    if (relatedId && mongoose.Types.ObjectId.isValid(String(relatedId))) {
      query.relatedId = new mongoose.Types.ObjectId(String(relatedId));
    }

    if (fromDate || toDate) {
      query.from = {};
      if (fromDate) query.from.$gte = new Date(fromDate);
      if (toDate) query.from.$lte = new Date(toDate);
    }

    // Role-based visibility: Sub-admins see meetings they host, created, or participate in
    if (req.admin?.role !== "super_admin") {
      const adminId = req.admin?._id;
      const adminName = req.admin?.name;
      const roleFilter = [
        { host: adminId },
        { createdBy: adminId },
        ...(adminName ? [{ participants: adminName }] : []),
      ];

      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: roleFilter }];
        delete query.$or;
      } else {
        query.$or = roleFilter;
      }
    }

    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), "i");
      const searchFilter = [
        { title: searchRegex },
        { location: searchRegex },
        { relatedName: searchRegex },
        { description: searchRegex },
        { hostName: searchRegex },
      ];

      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: searchFilter }];
        delete query.$or;
      } else {
        query.$or = searchFilter;
      }
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const [total, meetings] = await Promise.all([
      Meeting.countDocuments(query),
      Meeting.find(query).sort({ from: 1 }).skip(skip).limit(limitNum),
    ]);

    const formattedMeetings = await Promise.all(
      meetings.map((m) => formatMeetingForClient(m))
    );

    res.status(STATUS_CODES.OK).json({
      success: true,
      meetings: formattedMeetings,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Get Meeting summary metrics
 * GET /api/v1/meetings/summary
 */
export const getMeetingsSummary = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const baseQuery: any = {};
    if (req.admin?.role !== "super_admin") {
      const adminId = req.admin?._id;
      const adminName = req.admin?.name;
      baseQuery.$or = [
        { host: adminId },
        { createdBy: adminId },
        ...(adminName ? [{ participants: adminName }] : []),
      ];
    }

    const [total, scheduled, completed, cancelled, todayCount, upcomingCount] =
      await Promise.all([
        Meeting.countDocuments({ ...baseQuery }),
        Meeting.countDocuments({ ...baseQuery, status: "Scheduled" }),
        Meeting.countDocuments({ ...baseQuery, status: "Completed" }),
        Meeting.countDocuments({ ...baseQuery, status: "Cancelled" }),
        Meeting.countDocuments({
          ...baseQuery,
          status: "Scheduled",
          from: { $gte: startOfToday, $lte: endOfToday },
        }),
        Meeting.countDocuments({
          ...baseQuery,
          status: "Scheduled",
          from: { $gt: endOfToday },
        }),
      ]);

    res.status(STATUS_CODES.OK).json({
      success: true,
      summary: {
        total,
        scheduled,
        completed,
        cancelled,
        today: todayCount,
        upcoming: upcomingCount,
      },
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Get meetings related to a specific Lead, Contact, or Deal
 * GET /api/v1/meetings/related/:relatedType/:relatedId
 */
export const getRelatedMeetings = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { relatedType, relatedId } = req.params;

    if (!relatedType || !relatedId) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "relatedType and relatedId are required",
      });
      return;
    }

    if (!mongoose.Types.ObjectId.isValid(String(relatedId || ""))) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid related record ID",
      });
      return;
    }

    const query: Record<string, any> = {
      relatedType,
      relatedId: new mongoose.Types.ObjectId(String(relatedId)),
    };

    const meetings = await Meeting.find(query).sort({ from: -1 });

    const formatted = await Promise.all(
      meetings.map((m) => formatMeetingForClient(m))
    );

    res.status(STATUS_CODES.OK).json({
      success: true,
      meetings: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Get single Meeting by ID
 * GET /api/v1/meetings/:id
 */
export const getMeetingById = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const meeting = await Meeting.findById(id);

    if (!meeting) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Meeting not found",
      });
      return;
    }

    const formatted = await formatMeetingForClient(meeting);

    res.status(STATUS_CODES.OK).json({
      success: true,
      meeting: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Update Meeting
 * PATCH /api/v1/meetings/:id
 */
export const updateMeeting = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const meeting = await Meeting.findById(id);

    if (!meeting) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Meeting not found",
      });
      return;
    }

    const updatableFields = [
      "title",
      "location",
      "allDay",
      "from",
      "to",
      "fromTime",
      "toTime",
      "host",
      "hostName",
      "participants",
      "relatedType",
      "relatedName",
      "addRelatedAsParticipant",
      "repeat",
      "reminder",
      "description",
      "status",
      "outcomeNotes",
    ];

    for (const field of updatableFields) {
      if (req.body[field] !== undefined) {
        if (field === "from" || field === "to") {
          (meeting as any)[field] = new Date(req.body[field]);
        } else {
          (meeting as any)[field] = req.body[field];
        }
      }
    }

    if (req.body.relatedId !== undefined) {
      if (req.body.relatedId && mongoose.Types.ObjectId.isValid(String(req.body.relatedId))) {
        meeting.relatedId = new mongoose.Types.ObjectId(String(req.body.relatedId));
      } else {
        meeting.relatedId = null;
      }
    }

    if (req.body.host && req.body.host !== meeting.host?.toString()) {
      const hostUser = await Admin.findById(req.body.host).select("name");
      if (hostUser) {
        meeting.hostName = hostUser.name;
      }
    }

    meeting.updatedBy = req.admin?._id
      ? new mongoose.Types.ObjectId(String(req.admin._id))
      : null;
    await meeting.save();

    const formatted = await formatMeetingForClient(meeting);

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Meeting updated successfully",
      meeting: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Update Meeting Status (e.g. Completed with outcome notes)
 * PATCH /api/v1/meetings/:id/status
 */
export const updateMeetingStatus = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const { status, outcomeNotes } = req.body;

    if (!status || !MEETING_STATUSES.includes(status)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: `Valid status required (${MEETING_STATUSES.join(", ")})`,
      });
      return;
    }

    const meeting = await Meeting.findById(id);
    if (!meeting) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Meeting not found",
      });
      return;
    }

    meeting.status = status as MeetingStatus;
    if (outcomeNotes !== undefined) {
      meeting.outcomeNotes = outcomeNotes;
    }
    meeting.updatedBy = req.admin?._id
      ? new mongoose.Types.ObjectId(String(req.admin._id))
      : null;

    await meeting.save();

    const formatted = await formatMeetingForClient(meeting);

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: `Meeting marked as ${status}`,
      meeting: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Delete Meeting
 * DELETE /api/v1/meetings/:id
 */
export const deleteMeeting = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const meeting = await Meeting.findById(id);

    if (!meeting) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Meeting not found",
      });
      return;
    }

    await meeting.deleteOne();

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Meeting deleted successfully",
    });
  } catch (error: any) {
    next(error);
  }
};
