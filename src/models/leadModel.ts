
import mongoose from "mongoose";

export const leadStatuses = [
  "Not Reachable",
  "Contacted",
  "Qualified",
  "Demo To be Fixed",
  "Demo Fixed",
  "Demo Completed",
  "Proposal Send",
  "Follow up",
  "Negotiation",
  "Closed Deal",
  "Lost Lead",
  "Junk Lead",
  "Not Qualified",
  "Meeting to be fixed",
  "Meeting completed",
] as const;

export type LeadStatus = (typeof leadStatuses)[number];

export const leadStages = [
  "New Lead",
  "Contacting",
  "Qualification",
  "Demo Scheduling",
  "Demo Completed",
  "Proposal Sent",
  "Negotiation",
  "Closed Won",
  "Closed Lost",
  "Closed Los",
] as const;

export type LeadStage = (typeof leadStages)[number];

export interface ILeadNote {
  _id?: mongoose.Types.ObjectId;
  content: string;
  authorName: string;
  authorId?: mongoose.Types.ObjectId | null;
  createdAt: Date;
}

export interface ILead extends mongoose.Document {
  firstName: string;
  lastName?: string;
  email: string;
  phoneNumber: string;
  industry?: string | null;
  company?: string | null;
  leadOwner: mongoose.Types.ObjectId;
  leadSource?: string | null;
  leadStatus: LeadStatus;
  leadStage: LeadStage;
  street?: string;
  state?: string;
  country?: string;
  city?: string;
  zipCode?: string;
  createdBy: mongoose.Types.ObjectId;
  notes?: string;
  notesList?: ILeadNote[];
  nextFollowupDate?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const leadSchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      required: true,
      trim: true,
    },

    lastName: {
      type: String,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },

    phoneNumber: {
      type: String,
      required: true,
      trim: true,
    },

    industry: {
      type: String,
      default: null,
    },

    company: {
      type: String,
      default: null,
    },

    leadOwner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
    },

    leadSource: {
      type: String,
      default: null,
    },

    leadStatus: {
      type: String,
      enum: leadStatuses,
      default: "Not Reachable",
    },

    leadStage: {
      type: String,
      enum: leadStages,
      default: "New Lead",
    },

    street: {
      type: String,
    },

    state: {
      type: String,
    },

    country: {
      type: String,
    },

    city: {
      type: String,
    },

    zipCode: {
      type: String,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
    },

    notes: {
      type: String,
      default: "",
    },

    notesList: [
      {
        content: { type: String, required: true },
        authorName: { type: String, default: "Super Admin" },
        authorId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Admin",
          default: null,
        },
        createdAt: { type: Date, default: Date.now },
      },
    ],

    nextFollowupDate: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for lead filtering
leadSchema.index({ leadOwner: 1 });
leadSchema.index({ leadStatus: 1 });
leadSchema.index({ leadStage: 1 });
leadSchema.index({ nextFollowupDate: 1 });

export const Lead: mongoose.Model<ILead> =
  (mongoose.models.Lead as mongoose.Model<ILead>) ||
  mongoose.model<ILead>("Lead", leadSchema);

export default Lead;
