import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export const contactTypes = [
  "Prospect",
  "Customer",
  "Partner",
  "Vendor",
  "Other",
] as const;

export type ContactType = (typeof contactTypes)[number];

export interface IContact extends Document {
  leadId?: Types.ObjectId | null;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  company?: string | null;
  industry?: string | null;
  designation?: string | null;
  contactType: ContactType;
  contactOwner: Types.ObjectId;
  source?: string | null;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

const contactSchema = new Schema<IContact>(
  {
    // Reference to original Lead
    leadId: {
      type: Schema.Types.ObjectId,
      ref: "Lead",
      default: null,
    },

    firstName: {
      type: String,
      required: true,
      trim: true,
    },

    lastName: {
      type: String,
      default: "",
      trim: true,
    },

    email: {
      type: String,
      default: "",
      lowercase: true,
      trim: true,
    },

    phoneNumber: {
      type: String,
      required: true,
      trim: true,
    },

    company: {
      type: String,
      default: null,
    },

    industry: {
      type: String,
      default: null,
    },

    designation: {
      type: String,
      default: null,
    },

    contactType: {
      type: String,
      enum: contactTypes,
      default: "Prospect",
    },

    contactOwner: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
    },

    source: {
      type: String,
      default: null,
    },

    notes: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

contactSchema.index(
  { leadId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      leadId: { $type: "objectId" },
    },
  }
);

contactSchema.index({ contactOwner: 1 });
contactSchema.index({ contactType: 1 });
contactSchema.index({ email: 1 });

export const Contact: Model<IContact> =
  (mongoose.models.Contact as Model<IContact>) ||
  mongoose.model<IContact>("Contact", contactSchema);

export default Contact;
