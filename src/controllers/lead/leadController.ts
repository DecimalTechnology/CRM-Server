import type { Response, NextFunction, Request } from "express";
import mongoose from "mongoose";
import Lead, { leadStatuses, leadStages } from "../../models/leadModel.js";
import Admin from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";

const formatLeadForClient = (lead: any) => {
  const obj = lead.toObject ? lead.toObject() : { ...lead };
  const ownerName =
    obj.leadOwner?.name ||
    (typeof obj.leadOwner === "string" ? obj.leadOwner : "Super Admin");
  const creatorName =
    obj.createdBy?.name ||
    (typeof obj.createdBy === "string" ? obj.createdBy : "Super Admin");
  const fullName = `${obj.firstName || ""} ${obj.lastName || ""}`.trim();

  return {
    ...obj,
    id: obj._id,
    name: fullName || obj.firstName || "Lead",
    phone: obj.phoneNumber || obj.phone || "",
    mobile: obj.phoneNumber || obj.mobile || "",
    leadOwner: ownerName,
    leadOwnerId: obj.leadOwner?._id || obj.leadOwner,
    createdBy: creatorName,
    createdById: obj.createdBy?._id || obj.createdBy,
    leadStage: obj.leadStage || "New Lead",
    stage: obj.leadStage || "New Lead",
    notesList: obj.notesList || [],
  };
};

/**
 * @desc    Get all leads with filtering, search, and pagination
 * @route   GET /api/v1/leads
 */
export const getAllLeads = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const {
      page = "1",
      limit = "20",
      search = "",
      status = "all",
      leadStatus = "",
      stage = "all",
      leadStage = "",
      leadOwner = "all",
      owner = "",
      leadSource = "all",
      source = "",
      industry = "all",
      tab = "all",
      sortBy = "createdAt",
      sortOrder = "desc",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit as string, 10) || 20);
    const skip = (pageNum - 1) * limitNum;

    const query: Record<string, any> = {};

    if (search && typeof search === "string" && search.trim()) {
      const regex = new RegExp(search.trim(), "i");
      query.$or = [
        { firstName: regex },
        { lastName: regex },
        { company: regex },
        { email: regex },
        { phoneNumber: regex },
      ];
    }

    const targetStatus = leadStatus || status;
    if (targetStatus && targetStatus !== "all" && targetStatus !== "-None-") {
      query.leadStatus = targetStatus;
    }

    const targetStage = leadStage || stage;
    if (targetStage && targetStage !== "all" && targetStage !== "-None-") {
      if (targetStage === "Closed Lost" || targetStage === "Closed Los") {
        query.leadStage = { $in: ["Closed Lost", "Closed Los"] };
      } else {
        query.leadStage = targetStage;
      }
    }

    const targetSource = source || leadSource;
    if (targetSource && targetSource !== "all" && targetSource !== "-None-") {
      query.leadSource = targetSource;
    }

    if (industry && industry !== "all" && industry !== "-None-") {
      query.industry = industry;
    }

    // Owner filter
    const targetOwner = owner || leadOwner;
    if (targetOwner && targetOwner !== "all") {
      if (mongoose.Types.ObjectId.isValid(targetOwner as string)) {
        query.leadOwner = targetOwner;
      } else {
        const matchingAdmins = await Admin.find({
          name: new RegExp(targetOwner as string, "i"),
        }).select("_id");
        if (matchingAdmins.length > 0) {
          query.leadOwner = { $in: matchingAdmins.map((a) => a._id) };
        }
      }
    }

    if (tab === "converted") {
      query.leadStatus = "Qualified";
    } else if (tab === "junk") {
      query.leadStatus = { $in: ["Junk Lead", "Lost Lead"] };
    }

    const [leads, totalRecords] = await Promise.all([
      Lead.find(query)
        .populate("leadOwner", "name email role")
        .populate("createdBy", "name email role")
        .sort({ [sortBy as string]: sortOrder === "asc" ? 1 : -1 })
        .skip(skip)
        .limit(limitNum),
      Lead.countDocuments(query),
    ]);

    res.status(STATUS_CODES.OK).json({
      success: true,
      totalRecords,
      totalPages: Math.ceil(totalRecords / limitNum) || 1,
      currentPage: pageNum,
      limit: limitNum,
      leads: leads.map(formatLeadForClient),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get lead by ID
 * @route   GET /api/v1/leads/:id
 */
export const getLeadById = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lead = await Lead.findById(req.params.id)
      .populate("leadOwner", "name email role")
      .populate("createdBy", "name email role");

    if (!lead) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Lead not found",
      });
      return;
    }

    res.status(STATUS_CODES.OK).json({
      success: true,
      lead: formatLeadForClient(lead),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Create new lead
 * @route   POST /api/v1/leads
 */
export const createLead = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const {
      firstName,
      lastName,
      email,
      phone,
      phoneNumber,
      company,
      industry,
      leadSource,
      leadStatus = "Not Reachable",
      leadStage = "New Lead",
      stage,
      leadOwner,
      notes,
      description,
      street,
      city,
      state,
      country,
      zipCode,
      nextFollowupDate,
    } = req.body;

    let creatorId = req.admin?._id;
    if (!creatorId) {
      const superAdmin = await Admin.findOne({ role: "super_admin" });
      creatorId = superAdmin?._id as any;
    }

    let ownerId = req.admin?._id;
    if (leadOwner) {
      if (mongoose.Types.ObjectId.isValid(leadOwner)) {
        ownerId = new mongoose.Types.ObjectId(leadOwner) as any;
      } else {
        const found = await Admin.findOne({
          name: new RegExp(leadOwner, "i"),
        });
        if (found) ownerId = found._id as any;
      }
    }

    const newLeadDoc = new Lead({
      firstName: firstName || "Lead",
      lastName: lastName || "",
      email: email || "lead@example.com",
      phoneNumber: phoneNumber || phone || "+971 50 000 0000",
      company: company || "",
      industry: industry || null,
      leadSource: leadSource || null,
      leadStatus,
      leadStage: stage || leadStage || "New Lead",
      leadOwner: ownerId || creatorId,
      createdBy: creatorId,
      street: street || "",
      city: city || "",
      state: state || "",
      country: country || "",
      zipCode: zipCode || "",
      notes: notes || description || "",
      nextFollowupDate: nextFollowupDate ? new Date(nextFollowupDate) : null,
    });

    const savedLead: any = await newLeadDoc.save();

    const populated = await Lead.findById(savedLead._id)
      .populate("leadOwner", "name email role")
      .populate("createdBy", "name email role");

    res.status(STATUS_CODES.CREATED).json({
      success: true,
      lead: formatLeadForClient(populated || savedLead),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Bulk import leads from CSV/JSON payload
 * @route   POST /api/v1/leads/import
 */
export const importLeads = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { leads: rawLeads, defaultOwnerId } = req.body;

    if (!Array.isArray(rawLeads) || rawLeads.length === 0) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "No leads data provided for import.",
      });
      return;
    }

    let creatorId = req.admin?._id;
    if (!creatorId) {
      const superAdmin = await Admin.findOne({ role: "super_admin" });
      creatorId = (superAdmin?._id as any) || new mongoose.Types.ObjectId();
    }

    // Cache admin lookups to match owner names or emails
    const allAdmins = await Admin.find().select("_id name email");
    const adminMapByName = new Map<string, mongoose.Types.ObjectId>();
    const adminMapById = new Set<string>();

    allAdmins.forEach((adm: any) => {
      if (adm.name) adminMapByName.set(adm.name.toLowerCase().trim(), adm._id as any);
      if (adm.email) adminMapByName.set(adm.email.toLowerCase().trim(), adm._id as any);
      adminMapById.add(adm._id.toString());
    });

    const validStatusSet = new Set(leadStatuses as readonly string[]);
    const validStageSet = new Set(leadStages as readonly string[]);

    const docsToInsert = [];
    const errors: Array<{ index: number; row: any; error: string }> = [];

    for (let i = 0; i < rawLeads.length; i++) {
      const item = rawLeads[i];
      let firstName = (item.firstName || "").trim();
      let lastName = (item.lastName || "").trim();

      // If user passed a combined "name" field
      if (!firstName && item.name && typeof item.name === "string") {
        const parts = item.name.trim().split(" ");
        firstName = parts[0] || "Lead";
        lastName = parts.slice(1).join(" ") || "";
      }

      const email = (item.email || "").trim().toLowerCase();
      const phoneNumber = (item.phoneNumber || item.phone || item.mobile || "").trim();

      if (!firstName && !email && !phoneNumber) {
        errors.push({
          index: i + 1,
          row: item,
          error: "Missing required contact info (Name, Email, or Phone).",
        });
        continue;
      }

      // Resolve owner
      let ownerId = creatorId;
      if (item.leadOwnerId && adminMapById.has(item.leadOwnerId)) {
        ownerId = new mongoose.Types.ObjectId(item.leadOwnerId);
      } else if (item.leadOwner && typeof item.leadOwner === "string") {
        const matched = adminMapByName.get(item.leadOwner.toLowerCase().trim());
        if (matched) {
          ownerId = matched;
        } else if (mongoose.Types.ObjectId.isValid(item.leadOwner)) {
          ownerId = new mongoose.Types.ObjectId(item.leadOwner);
        }
      } else if (defaultOwnerId && adminMapById.has(defaultOwnerId)) {
        ownerId = new mongoose.Types.ObjectId(defaultOwnerId);
      }

      const status = validStatusSet.has(item.leadStatus) ? item.leadStatus : "Not Reachable";
      const stage = validStageSet.has(item.leadStage || item.stage)
        ? (item.leadStage || item.stage)
        : "New Lead";

      docsToInsert.push({
        firstName: firstName || "Lead",
        lastName: lastName,
        email: email || `lead-${Date.now()}-${i}@crm.local`,
        phoneNumber: phoneNumber || "+1-000-000-0000",
        company: (item.company || "").trim() || null,
        industry: (item.industry || "").trim() || null,
        leadSource: (item.leadSource || item.source || "").trim() || null,
        leadStatus: status,
        leadStage: stage,
        leadOwner: ownerId,
        createdBy: creatorId,
        street: (item.street || "").trim(),
        city: (item.city || "").trim(),
        state: (item.state || "").trim(),
        country: (item.country || "").trim(),
        zipCode: (item.zipCode || "").trim(),
        notes: (item.notes || item.description || "").trim(),
      });
    }

    if (docsToInsert.length === 0) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "No valid lead rows could be processed.",
        errors,
      });
      return;
    }

    const inserted = await Lead.insertMany(docsToInsert, { ordered: false });

    res.status(STATUS_CODES.CREATED).json({
      success: true,
      message: `Successfully imported ${inserted.length} leads.`,
      importedCount: inserted.length,
      skippedCount: errors.length,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Update lead
 * @route   PUT /api/v1/leads/:id
 */
export const updateLead = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lead: any = await Lead.findById(req.params.id);
    if (!lead) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Lead not found",
      });
      return;
    }

    const {
      firstName,
      lastName,
      email,
      phone,
      phoneNumber,
      company,
      industry,
      leadSource,
      leadStatus,
      leadStage,
      stage,
      leadOwner,
      notes,
      description,
      street,
      city,
      state,
      country,
      zipCode,
      nextFollowupDate,
    } = req.body;

    if (firstName !== undefined) lead.firstName = firstName;
    if (lastName !== undefined) lead.lastName = lastName;
    if (email !== undefined) lead.email = email;
    if (phoneNumber !== undefined || phone !== undefined) lead.phoneNumber = phoneNumber || phone;
    if (company !== undefined) lead.company = company;
    if (industry !== undefined) lead.industry = industry;
    if (leadSource !== undefined) lead.leadSource = leadSource;
    if (leadStatus !== undefined) lead.leadStatus = leadStatus;
    if (leadStage !== undefined || stage !== undefined) lead.leadStage = stage !== undefined ? stage : leadStage;
    if (street !== undefined) lead.street = street;
    if (city !== undefined) lead.city = city;
    if (state !== undefined) lead.state = state;
    if (country !== undefined) lead.country = country;
    if (zipCode !== undefined) lead.zipCode = zipCode;
    if (nextFollowupDate !== undefined) lead.nextFollowupDate = nextFollowupDate ? new Date(nextFollowupDate) : null;
    if (notes !== undefined || description !== undefined) lead.notes = notes || description;

    if (leadOwner) {
      if (mongoose.Types.ObjectId.isValid(leadOwner)) {
        lead.leadOwner = leadOwner;
      } else {
        const found = await Admin.findOne({ name: new RegExp(leadOwner, "i") });
        if (found) lead.leadOwner = found._id;
      }
    }

    await lead.save();

    const populated = await Lead.findById(lead._id)
      .populate("leadOwner", "name email role")
      .populate("createdBy", "name email role");

    res.status(STATUS_CODES.OK).json({
      success: true,
      lead: formatLeadForClient(populated || lead),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Reassign lead owner
 * @route   PATCH /api/v1/leads/:id/reassign
 */
export const reassignLead = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { leadOwner } = req.body;
    const lead: any = await Lead.findById(req.params.id);
    if (!lead) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Lead not found",
      });
      return;
    }

    if (leadOwner) {
      if (mongoose.Types.ObjectId.isValid(leadOwner)) {
        lead.leadOwner = leadOwner;
      } else {
        const found = await Admin.findOne({ name: new RegExp(leadOwner, "i") });
        if (found) lead.leadOwner = found._id;
      }
    }

    await lead.save();

    const populated = await Lead.findById(lead._id)
      .populate("leadOwner", "name email role")
      .populate("createdBy", "name email role");

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Lead reassigned successfully",
      lead: formatLeadForClient(populated || lead),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Delete lead
 * @route   DELETE /api/v1/leads/:id
 */
export const deleteLead = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lead = await Lead.findByIdAndDelete(req.params.id);
    if (!lead) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Lead not found",
      });
      return;
    }

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Lead deleted successfully",
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get all notes for a lead
 * @route   GET /api/v1/leads/:id/notes
 */
export const getLeadNotes = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lead = await Lead.findById(req.params.id);
    if (!lead) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Lead not found",
      });
      return;
    }

    let notes = (lead as any).notesList || [];

    // If notesList is empty but lead.notes has text, include it as initial note
    if (notes.length === 0 && lead.notes && lead.notes.trim()) {
      notes = [
        {
          _id: new mongoose.Types.ObjectId(),
          content: lead.notes.trim(),
          authorName: "Initial Note",
          createdAt: lead.createdAt || new Date(),
        },
      ];
    }

    res.status(STATUS_CODES.OK).json({
      success: true,
      notes,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Add a note to a lead
 * @route   POST /api/v1/leads/:id/notes
 */
export const addLeadNote = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { content, authorName } = req.body;

    if (!content || !content.trim()) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Note content is required",
      });
      return;
    }

    const lead: any = await Lead.findById(req.params.id);
    if (!lead) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Lead not found",
      });
      return;
    }

    const noteAuthor =
      authorName || req.admin?.name || "Super Admin";
    const authorId = req.admin?._id || null;

    const newNote = {
      _id: new mongoose.Types.ObjectId(),
      content: content.trim(),
      authorName: noteAuthor,
      authorId,
      createdAt: new Date(),
    };

    if (!lead.notesList) {
      lead.notesList = [];
    }

    lead.notesList.push(newNote);
    lead.notes = content.trim(); // Keep sync with lead.notes summary
    await lead.save();

    res.status(STATUS_CODES.CREATED).json({
      success: true,
      message: "Note added successfully",
      note: newNote,
      notes: lead.notesList,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Delete a note from a lead
 * @route   DELETE /api/v1/leads/:id/notes/:noteId
 */
export const deleteLeadNote = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id, noteId } = req.params;
    const lead: any = await Lead.findById(id);
    if (!lead) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Lead not found",
      });
      return;
    }

    if (!lead.notesList || lead.notesList.length === 0) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Note not found",
      });
      return;
    }

    lead.notesList = lead.notesList.filter(
      (n: any) => n._id?.toString() !== noteId && n.id !== noteId
    );
    await lead.save();

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Note deleted successfully",
      notes: lead.notesList,
    });
  } catch (error: any) {
    next(error);
  }
};
