import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import Deal, { type IDeal } from "../../models/dealModel.js";
import Lead from "../../models/leadModel.js";
import Contact from "../../models/contactModel.js";
import Admin from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";
import {
  DEAL_STAGES,
  STAGE_PROBABILITIES,
  DEFAULT_CURRENCY,
  type DealStage,
} from "../../constants/salesConstants.js";

/**
 * Format deal document for client response
 */
export const formatDealForClient = (deal: any) => {
  const obj = deal.toObject ? deal.toObject() : { ...deal };
  const ownerObj = obj.owner;
  const leadObj = obj.leadId;
  const contactObj = obj.contactId;

  const leadName = leadObj
    ? `${leadObj.firstName || ""} ${leadObj.lastName || ""}`.trim() || leadObj.company || "Lead"
    : null;

  const contactName = contactObj
    ? `${contactObj.firstName || ""} ${contactObj.lastName || ""}`.trim() || contactObj.company || "Contact"
    : null;

  const weightedValue = Math.round(((obj.dealValue || 0) * (obj.probability || 0)) / 100);

  return {
    ...obj,
    id: obj._id,
    weightedValue,
    ownerName: typeof ownerObj === "object" ? ownerObj?.name : "Owner",
    ownerEmail: typeof ownerObj === "object" ? ownerObj?.email : null,
    ownerId: typeof ownerObj === "object" ? ownerObj?._id : ownerObj,
    leadName,
    contactName,
    company: leadObj?.company || contactObj?.company || "",
    createdByName: obj.createdBy?.name || "Admin",
    updatedByName: obj.updatedBy?.name || null,
  };
};

/**
 * @desc    Create a new Deal
 * @route   POST /api/v1/admin/deals
 */
export const createDeal = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      res.status(STATUS_CODES.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const {
      title,
      leadId,
      contactId,
      owner,
      service,
      dealValue,
      currency = DEFAULT_CURRENCY,
      stage = "Lead / Inquiry",
      probability,
      expectedCloseDate,
      actualClosedDate,
      description = "",
      nextFollowupDate,
    } = req.body;

    if (!title || !title.trim()) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Deal title is required",
      });
      return;
    }

    if (!service || !service.trim()) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Service is required",
      });
      return;
    }

    const parsedValue = Number(dealValue);
    if (isNaN(parsedValue) || parsedValue < 0) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Deal value must be a non-negative number",
      });
      return;
    }

    if (!DEAL_STAGES.includes(stage as DealStage)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: `Invalid deal stage. Allowed stages: ${DEAL_STAGES.join(", ")}`,
      });
      return;
    }

    // Determine deal owner:
    // Sub-admins can only assign deals to themselves. Super admins can assign to anyone.
    let resolvedOwnerId: mongoose.Types.ObjectId;
    if (req.admin.role === "super_admin") {
      if (owner && mongoose.Types.ObjectId.isValid(owner)) {
        resolvedOwnerId = new mongoose.Types.ObjectId(owner);
      } else if (owner && typeof owner === "string") {
        const found = await Admin.findOne({ name: new RegExp(owner, "i") });
        resolvedOwnerId = found ? (found._id as any) : req.admin._id;
      } else {
        resolvedOwnerId = req.admin._id;
      }
    } else {
      resolvedOwnerId = req.admin._id;
    }

    // Validate Lead if provided
    let validLeadId: mongoose.Types.ObjectId | null = null;
    if (leadId) {
      if (!mongoose.Types.ObjectId.isValid(leadId)) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Invalid leadId format",
        });
        return;
      }
      validLeadId = new mongoose.Types.ObjectId(leadId);
    }

    // Validate Contact if provided
    let validContactId: mongoose.Types.ObjectId | null = null;
    if (contactId) {
      if (!mongoose.Types.ObjectId.isValid(contactId)) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Invalid contactId format",
        });
        return;
      }
      validContactId = new mongoose.Types.ObjectId(contactId);
    }

    // Determine probability
    let finalProb = STAGE_PROBABILITIES[stage as DealStage] ?? 10;
    if (probability !== undefined && probability !== null && !isNaN(Number(probability))) {
      finalProb = Math.min(100, Math.max(0, Number(probability)));
    }
    if (stage === "Won") finalProb = 100;
    if (stage === "Lost") finalProb = 0;

    let finalActualClosed = actualClosedDate ? new Date(actualClosedDate) : null;
    if ((stage === "Won" || stage === "Lost") && !finalActualClosed) {
      finalActualClosed = new Date();
    }

    const newDeal = new Deal({
      title: title.trim(),
      leadId: validLeadId,
      contactId: validContactId,
      owner: resolvedOwnerId,
      service: service.trim(),
      dealValue: parsedValue,
      currency: (currency || DEFAULT_CURRENCY).trim().toUpperCase(),
      stage,
      probability: finalProb,
      expectedCloseDate: expectedCloseDate ? new Date(expectedCloseDate) : null,
      actualClosedDate: finalActualClosed,
      description: (description || "").trim(),
      nextFollowupDate: nextFollowupDate ? new Date(nextFollowupDate) : null,
      createdBy: req.admin._id,
      updatedBy: req.admin._id,
    });

    const saved = await newDeal.save();

    const populated = await Deal.findById(saved._id)
      .populate("owner", "name email role")
      .populate("leadId", "firstName lastName company email phoneNumber")
      .populate("contactId", "firstName lastName company email phoneNumber")
      .populate("createdBy", "name email");

    res.status(STATUS_CODES.CREATED).json({
      success: true,
      message: "Deal created successfully",
      deal: formatDealForClient(populated || saved),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get all Deals with filtering, searching, and pagination
 * @route   GET /api/v1/admin/deals
 */
export const getAllDeals = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const {
      page = "1",
      limit = "50",
      search = "",
      stage = "all",
      service = "all",
      owner = "all",
      leadId,
      contactId,
      startDate,
      endDate,
      sortBy = "createdAt",
      sortOrder = "desc",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit as string, 10) || 50);
    const skip = (pageNum - 1) * limitNum;

    const query: Record<string, any> = {};

    // Ownership Scoping:
    // Sub-admins can ONLY view their own deals
    if (req.admin?.role !== "super_admin") {
      query.owner = req.admin?._id;
    } else if (owner && owner !== "all") {
      if (mongoose.Types.ObjectId.isValid(owner as string)) {
        query.owner = new mongoose.Types.ObjectId(owner as string);
      } else {
        const matchingAdmins = await Admin.find({
          name: new RegExp(owner as string, "i"),
        }).select("_id");
        if (matchingAdmins.length > 0) {
          query.owner = { $in: matchingAdmins.map((a) => a._id) };
        }
      }
    }

    if (stage && stage !== "all") {
      query.stage = stage;
    }

    if (service && service !== "all") {
      query.service = service;
    }

    if (leadId && mongoose.Types.ObjectId.isValid(leadId as string)) {
      query.leadId = new mongoose.Types.ObjectId(leadId as string);
    }

    if (contactId && mongoose.Types.ObjectId.isValid(contactId as string)) {
      query.contactId = new mongoose.Types.ObjectId(contactId as string);
    }

    if (search && typeof search === "string" && search.trim()) {
      const regex = new RegExp(search.trim(), "i");
      query.$or = [{ title: regex }, { service: regex }, { description: regex }];
    }

    if (startDate || endDate) {
      const dateFilter: Record<string, any> = {};
      if (startDate) dateFilter.$gte = new Date(startDate as string);
      if (endDate) dateFilter.$lte = new Date(endDate as string);
      query.$or = [
        { expectedCloseDate: dateFilter },
        { actualClosedDate: dateFilter },
      ];
    }

    const sortDir = sortOrder === "asc" ? 1 : -1;
    const sortField = (sortBy as string) || "createdAt";

    const [deals, totalRecords] = await Promise.all([
      Deal.find(query)
        .populate("owner", "name email role")
        .populate("leadId", "firstName lastName company email phoneNumber")
        .populate("contactId", "firstName lastName company email phoneNumber")
        .populate("createdBy", "name email")
        .sort({ [sortField]: sortDir })
        .skip(skip)
        .limit(limitNum),
      Deal.countDocuments(query),
    ]);

    res.status(STATUS_CODES.OK).json({
      success: true,
      totalRecords,
      totalPages: Math.ceil(totalRecords / limitNum) || 1,
      currentPage: pageNum,
      limit: limitNum,
      deals: deals.map(formatDealForClient),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get Deal by ID
 * @route   GET /api/v1/admin/deals/:id
 */
export const getDealById = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid deal ID",
      });
      return;
    }

    const deal = await Deal.findById(id)
      .populate("owner", "name email role")
      .populate("leadId", "firstName lastName company email phoneNumber")
      .populate("contactId", "firstName lastName company email phoneNumber")
      .populate("createdBy", "name email")
      .populate("updatedBy", "name email");

    if (!deal) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Deal not found",
      });
      return;
    }

    // Role check: Sub-admin can only view own deal
    if (
      req.admin?.role !== "super_admin" &&
      String((deal.owner as any)._id || deal.owner) !== String(req.admin?._id)
    ) {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Access denied: You can only view your own deals",
      });
      return;
    }

    res.status(STATUS_CODES.OK).json({
      success: true,
      deal: formatDealForClient(deal),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Update Deal
 * @route   PATCH /api/v1/admin/deals/:id or PUT /:id
 */
export const updateDeal = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid deal ID",
      });
      return;
    }

    const deal = await Deal.findById(id);
    if (!deal) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Deal not found",
      });
      return;
    }

    // Access check: Only super admin or deal owner can update
    if (
      req.admin?.role !== "super_admin" &&
      String(deal.owner) !== String(req.admin?._id)
    ) {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Access denied: You can only modify your own deals",
      });
      return;
    }

    const {
      title,
      leadId,
      contactId,
      owner,
      service,
      dealValue,
      currency,
      stage,
      probability,
      expectedCloseDate,
      actualClosedDate,
      description,
      nextFollowupDate,
    } = req.body;

    if (title !== undefined) {
      if (!title.trim()) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Deal title cannot be empty",
        });
        return;
      }
      deal.title = title.trim();
    }

    if (service !== undefined) {
      if (!service.trim()) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Service cannot be empty",
        });
        return;
      }
      deal.service = service.trim();
    }

    if (dealValue !== undefined) {
      const parsedVal = Number(dealValue);
      if (isNaN(parsedVal) || parsedVal < 0) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Deal value must be a non-negative number",
        });
        return;
      }
      deal.dealValue = parsedVal;
    }

    if (currency !== undefined) {
      deal.currency = currency.trim().toUpperCase() || DEFAULT_CURRENCY;
    }

    if (description !== undefined) {
      deal.description = description.trim();
    }

    if (expectedCloseDate !== undefined) {
      deal.expectedCloseDate = expectedCloseDate ? new Date(expectedCloseDate) : null;
    }

    if (nextFollowupDate !== undefined) {
      deal.nextFollowupDate = nextFollowupDate ? new Date(nextFollowupDate) : null;
    }

    if (leadId !== undefined) {
      deal.leadId = leadId && mongoose.Types.ObjectId.isValid(leadId) ? new mongoose.Types.ObjectId(leadId) : null;
    }

    if (contactId !== undefined) {
      deal.contactId = contactId && mongoose.Types.ObjectId.isValid(contactId) ? new mongoose.Types.ObjectId(contactId) : null;
    }

    // Owner can only be changed by super admin
    if (owner !== undefined && req.admin?.role === "super_admin") {
      if (mongoose.Types.ObjectId.isValid(owner)) {
        deal.owner = new mongoose.Types.ObjectId(owner);
      }
    }

    // Handle stage change & probability update
    if (stage !== undefined && DEAL_STAGES.includes(stage as DealStage)) {
      deal.stage = stage as DealStage;

      if (stage === "Won") {
        deal.probability = 100;
        deal.actualClosedDate = actualClosedDate ? new Date(actualClosedDate) : (deal.actualClosedDate || new Date());
      } else if (stage === "Lost") {
        deal.probability = 0;
        deal.actualClosedDate = actualClosedDate ? new Date(actualClosedDate) : (deal.actualClosedDate || new Date());
      } else {
        // Open deal
        if (probability !== undefined && !isNaN(Number(probability))) {
          deal.probability = Math.min(100, Math.max(0, Number(probability)));
        } else {
          deal.probability = STAGE_PROBABILITIES[stage as DealStage] ?? 10;
        }
        deal.actualClosedDate = null;
      }
    } else if (probability !== undefined && !isNaN(Number(probability))) {
      // Direct probability update on open deals
      if (deal.stage !== "Won" && deal.stage !== "Lost") {
        deal.probability = Math.min(100, Math.max(0, Number(probability)));
      }
    }

    if (actualClosedDate !== undefined) {
      deal.actualClosedDate = actualClosedDate ? new Date(actualClosedDate) : null;
    }

    deal.updatedBy = (req.admin?._id as any) || null;

    const saved = await deal.save();

    const populated = await Deal.findById(saved._id)
      .populate("owner", "name email role")
      .populate("leadId", "firstName lastName company email phoneNumber")
      .populate("contactId", "firstName lastName company email phoneNumber")
      .populate("createdBy", "name email")
      .populate("updatedBy", "name email");

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Deal updated successfully",
      deal: formatDealForClient(populated || saved),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Quick Stage Update for Kanban drag-and-drop
 * @route   PATCH /api/v1/admin/deals/:id/stage
 */
export const updateDealStage = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    const { stage } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid deal ID",
      });
      return;
    }

    if (!DEAL_STAGES.includes(stage as DealStage)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: `Invalid stage. Allowed: ${DEAL_STAGES.join(", ")}`,
      });
      return;
    }

    const deal = await Deal.findById(id);
    if (!deal) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Deal not found",
      });
      return;
    }

    // Role check: Only Super admin or deal owner can move stages
    if (
      req.admin?.role !== "super_admin" &&
      String(deal.owner) !== String(req.admin?._id)
    ) {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Access denied: You cannot move another user's deal",
      });
      return;
    }

    deal.stage = stage as DealStage;
    if (stage === "Won") {
      deal.probability = 100;
      deal.actualClosedDate = new Date();
    } else if (stage === "Lost") {
      deal.probability = 0;
      deal.actualClosedDate = new Date();
    } else {
      deal.probability = STAGE_PROBABILITIES[stage as DealStage] ?? 10;
      deal.actualClosedDate = null;
    }

    deal.updatedBy = (req.admin?._id as any) || null;
    const saved = await deal.save();

    const populated = await Deal.findById(saved._id)
      .populate("owner", "name email role")
      .populate("leadId", "firstName lastName company email phoneNumber")
      .populate("contactId", "firstName lastName company email phoneNumber");

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: `Deal moved to ${stage}`,
      deal: formatDealForClient(populated || saved),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Delete Deal
 * @route   DELETE /api/v1/admin/deals/:id
 */
export const deleteDeal = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid deal ID",
      });
      return;
    }

    const deal = await Deal.findById(id);
    if (!deal) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Deal not found",
      });
      return;
    }

    // Access check: Super admin or owner
    if (
      req.admin?.role !== "super_admin" &&
      String(deal.owner) !== String(req.admin?._id)
    ) {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Access denied: You can only delete your own deals",
      });
      return;
    }

    await Deal.findByIdAndDelete(id);

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Deal deleted successfully",
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get Deals linked to a Lead
 * @route   GET /api/v1/admin/deals/lead/:leadId
 */
export const getDealsByLeadId = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const leadId = String(req.params.leadId || "");
    if (!mongoose.Types.ObjectId.isValid(leadId)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid lead ID",
      });
      return;
    }

    const query: Record<string, any> = {
      leadId: new mongoose.Types.ObjectId(leadId),
    };

    if (req.admin?.role !== "super_admin") {
      query.owner = req.admin?._id;
    }

    const deals = await Deal.find(query)
      .populate("owner", "name email role")
      .sort({ createdAt: -1 });

    res.status(STATUS_CODES.OK).json({
      success: true,
      deals: deals.map(formatDealForClient),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get Deals linked to a Contact
 * @route   GET /api/v1/admin/deals/contact/:contactId
 */
export const getDealsByContactId = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const contactId = String(req.params.contactId || "");
    if (!mongoose.Types.ObjectId.isValid(contactId)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid contact ID",
      });
      return;
    }

    const query: Record<string, any> = {
      contactId: new mongoose.Types.ObjectId(contactId),
    };

    if (req.admin?.role !== "super_admin") {
      query.owner = req.admin?._id;
    }

    const deals = await Deal.find(query)
      .populate("owner", "name email role")
      .sort({ createdAt: -1 });

    res.status(STATUS_CODES.OK).json({
      success: true,
      deals: deals.map(formatDealForClient),
    });
  } catch (error: any) {
    next(error);
  }
};
