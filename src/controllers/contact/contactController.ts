import type { Response, NextFunction, Request } from "express";
import mongoose from "mongoose";
import Contact from "../../models/contactModel.js";
import Admin from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";

const formatContactForClient = (contact: any) => {
  const obj = contact.toObject ? contact.toObject() : { ...contact };
  const ownerName =
    obj.contactOwner?.name ||
    (typeof obj.contactOwner === "string" ? obj.contactOwner : "Super Admin");
  const fullName = `${obj.firstName || ""} ${obj.lastName || ""}`.trim();

  return {
    ...obj,
    id: obj._id,
    name: fullName || obj.firstName || "Contact",
    phone: obj.phoneNumber || obj.phone || "",
    mobile: obj.phoneNumber || obj.mobile || "",
    contactOwner: ownerName,
    contactOwnerId: obj.contactOwner?._id || obj.contactOwner,
    lead: obj.leadId && typeof obj.leadId === "object" ? obj.leadId : undefined,
  };
};

/**
 * @desc    Get all contacts with filtering, search, and pagination
 * @route   GET /api/v1/contacts
 */
export const getAllContacts = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const {
      page = "1",
      limit = "20",
      search = "",
      contactType = "all",
      type = "",
      contactOwner = "all",
      owner = "",
      industry = "all",
      source = "",
      leadSource = "all",
      company = "",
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
        { designation: regex },
      ];
    }

    const targetType = type || contactType;
    if (targetType && targetType !== "all" && targetType !== "-None-") {
      query.contactType = targetType;
    }

    const targetSource = source || leadSource;
    if (targetSource && targetSource !== "all" && targetSource !== "-None-") {
      query.source = targetSource;
    }

    if (industry && industry !== "all" && industry !== "-None-") {
      query.industry = industry;
    }

    if (company && typeof company === "string" && company.trim()) {
      query.company = new RegExp(company.trim(), "i");
    }

    // Owner filter
    const targetOwner = owner || contactOwner;
    if (targetOwner && targetOwner !== "all") {
      if (mongoose.Types.ObjectId.isValid(targetOwner as string)) {
        query.contactOwner = targetOwner;
      } else {
        const matchingAdmins = await Admin.find({
          name: new RegExp(targetOwner as string, "i"),
        }).select("_id");
        if (matchingAdmins.length > 0) {
          query.contactOwner = { $in: matchingAdmins.map((a) => a._id) };
        }
      }
    }

    const [contacts, totalRecords] = await Promise.all([
      Contact.find(query)
        .populate("contactOwner", "name email role")
        .populate("leadId", "firstName lastName company leadStatus leadStage email phoneNumber")
        .sort({ [sortBy as string]: sortOrder === "asc" ? 1 : -1 })
        .skip(skip)
        .limit(limitNum),
      Contact.countDocuments(query),
    ]);

    res.status(STATUS_CODES.OK).json({
      success: true,
      totalRecords,
      totalPages: Math.ceil(totalRecords / limitNum) || 1,
      currentPage: pageNum,
      limit: limitNum,
      contacts: contacts.map(formatContactForClient),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get contact by ID
 * @route   GET /api/v1/contacts/:id
 */
export const getContactById = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id as string)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid contact ID format",
      });
      return;
    }

    const contact = await Contact.findById(id)
      .populate("contactOwner", "name email role")
      .populate("leadId", "firstName lastName company leadStatus leadStage email phoneNumber");

    if (!contact) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Contact not found",
      });
      return;
    }

    res.status(STATUS_CODES.OK).json({
      success: true,
      contact: formatContactForClient(contact),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get contact by Lead ID
 * @route   GET /api/v1/contacts/lead/:leadId
 */
export const getContactByLeadId = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { leadId } = req.params as any;
    if (!mongoose.Types.ObjectId.isValid(leadId as string)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid lead ID format",
      });
      return;
    }

    const contact = await Contact.findOne({ leadId })
      .populate("contactOwner", "name email role")
      .populate("leadId", "firstName lastName company leadStatus leadStage email phoneNumber");

    if (!contact) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "No contact found for this lead",
      });
      return;
    }

    res.status(STATUS_CODES.OK).json({
      success: true,
      contact: formatContactForClient(contact),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Create new contact
 * @route   POST /api/v1/contacts
 */
export const createContact = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const {
      firstName,
      lastName = "",
      email = "",
      phoneNumber,
      phone,
      company = null,
      industry = null,
      designation = null,
      contactType = "Prospect",
      contactOwner,
      owner,
      leadId = null,
      source = null,
      notes = "",
      description,
    } = req.body;

    const finalPhone = phoneNumber || phone;
    if (!firstName || !finalPhone) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "First name and phone number are required",
      });
      return;
    }

    // If leadId is provided, check if valid and not already linked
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
      const existingLinkedContact = await Contact.findOne({ leadId: validLeadId });
      if (existingLinkedContact) {
        res.status(STATUS_CODES.CONFLICT).json({
          success: false,
          message: "A contact is already linked to this lead",
          contactId: existingLinkedContact._id,
        });
        return;
      }
    }

    // Resolve owner
    let ownerId: mongoose.Types.ObjectId | undefined;
    const targetOwner = contactOwner || owner;
    if (targetOwner) {
      if (mongoose.Types.ObjectId.isValid(targetOwner)) {
        ownerId = new mongoose.Types.ObjectId(targetOwner);
      } else {
        const found = await Admin.findOne({ name: new RegExp(targetOwner, "i") });
        if (found) ownerId = found._id as any;
      }
    }

    if (!ownerId) {
      ownerId = req.admin?._id;
    }

    if (!ownerId) {
      const superAdmin = await Admin.findOne({ role: "super_admin" });
      ownerId = superAdmin?._id as any;
    }

    if (!ownerId) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "A valid contactOwner is required",
      });
      return;
    }

    const newContact = new Contact({
      leadId: validLeadId,
      firstName: firstName.trim(),
      lastName: (lastName || "").trim(),
      email: (email || "").trim().toLowerCase(),
      phoneNumber: finalPhone.trim(),
      company: company || null,
      industry: industry || null,
      designation: designation || null,
      contactType: contactType || "Prospect",
      contactOwner: ownerId,
      source: source || null,
      notes: notes || description || "",
    });

    const savedContact = await newContact.save();

    const populated = await Contact.findById(savedContact._id)
      .populate("contactOwner", "name email role")
      .populate("leadId", "firstName lastName company leadStatus leadStage email phoneNumber");

    res.status(STATUS_CODES.CREATED).json({
      success: true,
      message: "Contact created successfully",
      contact: formatContactForClient(populated || savedContact),
    });
  } catch (error: any) {
    if (error?.code === 11000) {
      res.status(STATUS_CODES.CONFLICT).json({
        success: false,
        message: "A contact with this linked lead already exists",
      });
      return;
    }
    next(error);
  }
};

/**
 * @desc    Update contact
 * @route   PUT /api/v1/contacts/:id
 * @route   PATCH /api/v1/contacts/:id
 */
export const updateContact = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id as string)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid contact ID format",
      });
      return;
    }

    const contact: any = await Contact.findById(id);
    if (!contact) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Contact not found",
      });
      return;
    }

    const {
      firstName,
      lastName,
      email,
      phoneNumber,
      phone,
      company,
      industry,
      designation,
      contactType,
      contactOwner,
      owner,
      leadId,
      source,
      notes,
      description,
    } = req.body;

    if (firstName !== undefined) contact.firstName = firstName.trim();
    if (lastName !== undefined) contact.lastName = lastName.trim();
    if (email !== undefined) contact.email = email.trim().toLowerCase();
    if (phoneNumber !== undefined || phone !== undefined) contact.phoneNumber = (phoneNumber || phone).trim();
    if (company !== undefined) contact.company = company;
    if (industry !== undefined) contact.industry = industry;
    if (designation !== undefined) contact.designation = designation;
    if (contactType !== undefined) contact.contactType = contactType;
    if (source !== undefined) contact.source = source;
    if (notes !== undefined || description !== undefined) contact.notes = notes ?? description;

    if (leadId !== undefined) {
      if (leadId === null || leadId === "") {
        contact.leadId = null;
      } else if (mongoose.Types.ObjectId.isValid(leadId)) {
        contact.leadId = new mongoose.Types.ObjectId(leadId);
      } else {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Invalid leadId format",
        });
        return;
      }
    }

    const targetOwner = contactOwner || owner;
    if (targetOwner) {
      if (mongoose.Types.ObjectId.isValid(targetOwner)) {
        contact.contactOwner = new mongoose.Types.ObjectId(targetOwner);
      } else {
        const found = await Admin.findOne({ name: new RegExp(targetOwner, "i") });
        if (found) contact.contactOwner = found._id;
      }
    }

    await contact.save();

    const populated = await Contact.findById(contact._id)
      .populate("contactOwner", "name email role")
      .populate("leadId", "firstName lastName company leadStatus leadStage email phoneNumber");

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Contact updated successfully",
      contact: formatContactForClient(populated || contact),
    });
  } catch (error: any) {
    if (error?.code === 11000) {
      res.status(STATUS_CODES.CONFLICT).json({
        success: false,
        message: "Another contact is already linked to this lead",
      });
      return;
    }
    next(error);
  }
};

/**
 * @desc    Reassign contact owner
 * @route   PATCH /api/v1/contacts/:id/reassign
 */
export const reassignContact = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const { contactOwner, owner } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id as string)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid contact ID format",
      });
      return;
    }

    const contact: any = await Contact.findById(id);
    if (!contact) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Contact not found",
      });
      return;
    }

    const targetOwner = contactOwner || owner;
    if (!targetOwner) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Target owner is required",
      });
      return;
    }

    if (mongoose.Types.ObjectId.isValid(targetOwner)) {
      contact.contactOwner = new mongoose.Types.ObjectId(targetOwner);
    } else {
      const found = await Admin.findOne({ name: new RegExp(targetOwner, "i") });
      if (!found) {
        res.status(STATUS_CODES.NOT_FOUND).json({
          success: false,
          message: "Target owner admin not found",
        });
        return;
      }
      contact.contactOwner = found._id;
    }

    await contact.save();

    const populated = await Contact.findById(contact._id)
      .populate("contactOwner", "name email role")
      .populate("leadId", "firstName lastName company leadStatus leadStage email phoneNumber");

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Contact reassigned successfully",
      contact: formatContactForClient(populated || contact),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Delete contact
 * @route   DELETE /api/v1/contacts/:id
 */
export const deleteContact = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id as string)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid contact ID format",
      });
      return;
    }

    const contact = await Contact.findByIdAndDelete(id);
    if (!contact) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Contact not found",
      });
      return;
    }

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Contact deleted successfully",
    });
  } catch (error: any) {
    next(error);
  }
};
