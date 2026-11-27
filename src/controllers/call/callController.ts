import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import Call, { type ICall } from "../../models/callModel.js";
import Admin from "../../models/adminModel.js";
import Lead from "../../models/leadModel.js";
import Contact from "../../models/contactModel.js";
import Deal from "../../models/dealModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";
import {
  CALL_STATUSES,
  type CallStatus,
} from "../../constants/callConstants.js";
import { sendCallScheduledEmail } from "../../utils/emailService.js";

/**
 * Format a Call document for client response with populated owner and related entity
 */
export const formatCallForClient = async (call: any) => {
  const obj = call.toObject ? call.toObject() : { ...call };

  let ownerInfo: any = null;
  if (obj.callOwner && mongoose.Types.ObjectId.isValid(obj.callOwner)) {
    const adminUser = await Admin.findById(obj.callOwner).select("name email role");
    if (adminUser) {
      ownerInfo = {
        id: adminUser._id,
        name: adminUser.name,
        email: adminUser.email,
        role: adminUser.role,
      };
      if (!obj.callOwnerName) {
        obj.callOwnerName = adminUser.name;
      }
    }
  }

  let relatedSummary: any = null;
  if (obj.callFor && obj.relatedId && mongoose.Types.ObjectId.isValid(obj.relatedId)) {
    try {
      if (obj.callFor === "Lead") {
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
      } else if (obj.callFor === "Contact") {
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
      } else if (obj.callFor === "Deal") {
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
    callOwner: ownerInfo || { id: obj.callOwner, name: obj.callOwnerName || "Owner" },
    relatedSummary,
  };
};

/**
 * Create a new Call (Schedule a call or Log a call)
 * POST /api/v1/calls
 */
export const createCall = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const creatorId = req.admin?._id;
    if (!creatorId) {
      res.status(STATUS_CODES.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required to create or log a call",
      });
      return;
    }

    const {
      callFor,
      relatedId,
      relatedName,
      callType,
      callStatus,
      callStartTime,
      callStartTimeStr,
      callDurationMinutes = 0,
      callDurationSeconds = 0,
      callOwner,
      subject,
      reminder,
      callPurpose,
      callResult,
      notes,
    } = req.body;

    if (!callStartTime) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Call start date and time is required",
      });
      return;
    }

    const ownerId = callOwner || creatorId;
    let ownerName = req.body.callOwnerName || "";
    let ownerEmail = "";

    const ownerUser = await Admin.findById(ownerId).select("name email");
    if (ownerUser) {
      ownerName = ownerUser.name;
      ownerEmail = ownerUser.email;
    }

    // Safely cast relatedId
    let validRelatedId: mongoose.Types.ObjectId | null = null;
    if (relatedId && mongoose.Types.ObjectId.isValid(String(relatedId))) {
      validRelatedId = new mongoose.Types.ObjectId(String(relatedId));
    }

    // Determine related record name if not passed
    let finalRelatedName = relatedName || "";
    if (!finalRelatedName && callFor && validRelatedId) {
      if (callFor === "Lead") {
        const ld = await Lead.findById(validRelatedId).select("firstName lastName");
        if (ld) {
          finalRelatedName = `${ld.firstName || ""} ${ld.lastName || ""}`.trim();
        }
      } else if (callFor === "Contact") {
        const ct = await Contact.findById(validRelatedId).select("firstName lastName");
        if (ct) {
          finalRelatedName = `${ct.firstName || ""} ${ct.lastName || ""}`.trim();
        }
      }
    }

    const callSubject =
      subject && subject.trim().length > 0
        ? subject.trim()
        : finalRelatedName
        ? `Call with ${finalRelatedName}`
        : "Client Call";

    const minutes = Math.max(0, parseInt(String(callDurationMinutes), 10) || 0);
    const seconds = Math.max(0, Math.min(59, parseInt(String(callDurationSeconds), 10) || 0));
    const totalDurationSeconds = minutes * 60 + seconds;

    const newCall = new Call({
      callFor: callFor || "Lead",
      relatedId: validRelatedId,
      relatedName: finalRelatedName || null,
      callType: callType || "Outbound",
      callStatus: callStatus || "Scheduled",
      callStartTime: new Date(callStartTime),
      callStartTimeStr: callStartTimeStr || null,
      callDuration: totalDurationSeconds,
      callDurationMinutes: minutes,
      callDurationSeconds: seconds,
      callOwner: ownerId,
      callOwnerName: ownerName,
      subject: callSubject,
      reminder: reminder || "None",
      callPurpose: callPurpose || "Follow-up",
      callResult: callResult || null,
      notes: notes || "",
      createdBy: creatorId,
    });

    await newCall.save();

    // Trigger console notification if call is scheduled
    if (newCall.callStatus === "Scheduled" && ownerEmail) {
      try {
        await sendCallScheduledEmail({
          to: ownerEmail,
          recipientName: ownerName,
          subject: `[Call Scheduled] ${callSubject}`,
          callSubject,
          callFor: newCall.callFor,
          relatedRecordName: finalRelatedName,
          callType: newCall.callType,
          callStartTime: new Date(callStartTime).toLocaleString(),
          callOwnerName: ownerName,
          reminder,
          notes,
        });
      } catch (err) {
        console.warn("Could not dispatch call scheduled notification:", err);
      }
    }

    const formatted = await formatCallForClient(newCall);

    res.status(STATUS_CODES.CREATED).json({
      success: true,
      message: newCall.callStatus === "Completed" ? "Call logged successfully" : "Call scheduled successfully",
      call: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Get all calls with filters and pagination
 * GET /api/v1/calls
 */
export const getAllCalls = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const {
      status,
      callType,
      owner,
      callFor,
      relatedId,
      fromDate,
      toDate,
      search,
      page = "1",
      limit = "50",
    } = req.query as Record<string, string>;

    const query: any = {};

    if (status && status !== "All") {
      query.callStatus = status;
    }

    if (callType && callType !== "All") {
      query.callType = callType;
    }

    if (owner) {
      query.callOwner = owner;
    }

    if (callFor && callFor !== "All") {
      query.callFor = callFor;
    }

    if (relatedId && mongoose.Types.ObjectId.isValid(String(relatedId))) {
      query.relatedId = new mongoose.Types.ObjectId(String(relatedId));
    }

    if (fromDate || toDate) {
      query.callStartTime = {};
      if (fromDate) query.callStartTime.$gte = new Date(fromDate);
      if (toDate) query.callStartTime.$lte = new Date(toDate);
    }

    // Role-based visibility: Sub-admins see calls they own or created
    if (req.admin?.role !== "super_admin") {
      const adminId = req.admin?._id;
      const roleFilter = [
        { callOwner: adminId },
        { createdBy: adminId },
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
        { subject: searchRegex },
        { relatedName: searchRegex },
        { callOwnerName: searchRegex },
        { notes: searchRegex },
        { callPurpose: searchRegex },
        { callResult: searchRegex },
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

    const [total, calls] = await Promise.all([
      Call.countDocuments(query),
      Call.find(query).sort({ callStartTime: -1 }).skip(skip).limit(limitNum),
    ]);

    const formattedCalls = await Promise.all(
      calls.map((c) => formatCallForClient(c))
    );

    res.status(STATUS_CODES.OK).json({
      success: true,
      calls: formattedCalls,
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
 * Get Call summary metrics
 * GET /api/v1/calls/summary
 */
export const getCallsSummary = async (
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
      baseQuery.$or = [
        { callOwner: adminId },
        { createdBy: adminId },
      ];
    }

    const [total, scheduled, completed, cancelled, todayCount, overdueCount] =
      await Promise.all([
        Call.countDocuments({ ...baseQuery }),
        Call.countDocuments({ ...baseQuery, callStatus: "Scheduled" }),
        Call.countDocuments({ ...baseQuery, callStatus: "Completed" }),
        Call.countDocuments({ ...baseQuery, callStatus: "Cancelled" }),
        Call.countDocuments({
          ...baseQuery,
          callStartTime: { $gte: startOfToday, $lte: endOfToday },
        }),
        Call.countDocuments({
          ...baseQuery,
          callStatus: "Scheduled",
          callStartTime: { $lt: startOfToday },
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
        overdue: overdueCount,
      },
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Get calls related to a specific Lead, Contact, or Deal
 * GET /api/v1/calls/related/:relatedType/:relatedId
 */
export const getRelatedCalls = async (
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
      callFor: relatedType,
      relatedId: new mongoose.Types.ObjectId(String(relatedId)),
    };

    const calls = await Call.find(query).sort({ callStartTime: -1 });

    const formatted = await Promise.all(
      calls.map((c) => formatCallForClient(c))
    );

    res.status(STATUS_CODES.OK).json({
      success: true,
      calls: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Get single Call by ID
 * GET /api/v1/calls/:id
 */
export const getCallById = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const call = await Call.findById(id);

    if (!call) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Call not found",
      });
      return;
    }

    const formatted = await formatCallForClient(call);

    res.status(STATUS_CODES.OK).json({
      success: true,
      call: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Update Call
 * PATCH /api/v1/calls/:id
 */
export const updateCall = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const call = await Call.findById(id);

    if (!call) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Call not found",
      });
      return;
    }

    const updatableFields = [
      "callFor",
      "relatedName",
      "callType",
      "callStatus",
      "callStartTime",
      "callStartTimeStr",
      "callDurationMinutes",
      "callDurationSeconds",
      "callOwner",
      "subject",
      "reminder",
      "callPurpose",
      "callResult",
      "notes",
    ];

    for (const field of updatableFields) {
      if (req.body[field] !== undefined) {
        if (field === "callStartTime") {
          call.callStartTime = new Date(req.body[field]);
        } else {
          (call as any)[field] = req.body[field];
        }
      }
    }

    if (req.body.callDurationMinutes !== undefined || req.body.callDurationSeconds !== undefined) {
      const mins = call.callDurationMinutes || 0;
      const secs = call.callDurationSeconds || 0;
      call.callDuration = mins * 60 + secs;
    }

    if (req.body.relatedId !== undefined) {
      if (req.body.relatedId && mongoose.Types.ObjectId.isValid(String(req.body.relatedId))) {
        call.relatedId = new mongoose.Types.ObjectId(String(req.body.relatedId));
      } else {
        call.relatedId = null;
      }
    }

    if (req.body.callOwner && req.body.callOwner !== call.callOwner?.toString()) {
      const ownerUser = await Admin.findById(req.body.callOwner).select("name");
      if (ownerUser) {
        call.callOwnerName = ownerUser.name;
      }
    }

    call.updatedBy = req.admin?._id
      ? new mongoose.Types.ObjectId(String(req.admin._id))
      : null;
    await call.save();

    const formatted = await formatCallForClient(call);

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Call updated successfully",
      call: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Update Call Status (e.g. Completed with duration and result)
 * PATCH /api/v1/calls/:id/status
 */
export const updateCallStatus = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const { status, callDurationMinutes, callDurationSeconds, callResult, notes } = req.body;

    if (!status || !CALL_STATUSES.includes(status)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: `Valid status required (${CALL_STATUSES.join(", ")})`,
      });
      return;
    }

    const call = await Call.findById(id);
    if (!call) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Call not found",
      });
      return;
    }

    call.callStatus = status as CallStatus;
    if (callDurationMinutes !== undefined) {
      call.callDurationMinutes = parseInt(String(callDurationMinutes), 10) || 0;
    }
    if (callDurationSeconds !== undefined) {
      call.callDurationSeconds = parseInt(String(callDurationSeconds), 10) || 0;
    }
    call.callDuration = (call.callDurationMinutes || 0) * 60 + (call.callDurationSeconds || 0);

    if (callResult !== undefined) {
      call.callResult = callResult;
    }
    if (notes !== undefined) {
      call.notes = notes;
    }

    call.updatedBy = req.admin?._id
      ? new mongoose.Types.ObjectId(String(req.admin._id))
      : null;

    await call.save();

    const formatted = await formatCallForClient(call);

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: `Call marked as ${status}`,
      call: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * Delete Call
 * DELETE /api/v1/calls/:id
 */
export const deleteCall = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const call = await Call.findById(id);

    if (!call) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Call not found",
      });
      return;
    }

    await call.deleteOne();

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Call deleted successfully",
    });
  } catch (error: any) {
    next(error);
  }
};

