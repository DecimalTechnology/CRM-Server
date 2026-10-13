import mongoose, { Schema, Document } from "mongoose";

// ==================== INTERFACES ====================

export type LeadStatus = "NEW" | "CONTACTED" | "CLOSED";

export interface ICustomerLead extends Document {
  gym: mongoose.Types.ObjectId;
  provider: mongoose.Types.ObjectId;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  message?: string;
  source: string;
  status: LeadStatus;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// ==================== CUSTOMER LEAD SCHEMA ====================

const customerLeadSchema = new Schema<ICustomerLead>(
  {
    gym: {
      type: Schema.Types.ObjectId,
      ref: "Gym",
      required: [true, "Gym reference is required"],
      index: true,
    },
    provider: {
      type: Schema.Types.ObjectId,
      ref: "Provider",
      required: [true, "Provider reference is required"],
      index: true,
    },
    customerName: {
      type: String,
      required: [true, "Customer name is required"],
      trim: true,
    },
    customerPhone: {
      type: String,
      required: [true, "Customer phone number is required"],
      trim: true,
    },
    customerEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    message: {
      type: String,
      trim: true,
      default: "",
    },
    source: {
      type: String,
      enum: ["DAY_PASS_ENQUIRY", "MEMBERSHIP", "WHATSAPP", "DIRECT"],
      default: "DAY_PASS_ENQUIRY",
    },
    status: {
      type: String,
      enum: ["NEW", "CONTACTED", "CLOSED"],
      default: "NEW",
      index: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

export const CustomerLead = mongoose.model<ICustomerLead>(
  "CustomerLead",
  customerLeadSchema
);
export default CustomerLead;
