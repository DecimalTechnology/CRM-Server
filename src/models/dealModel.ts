import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import {
  DEAL_STAGES,
  STAGE_PROBABILITIES,
  DEFAULT_CURRENCY,
  type DealStage,
} from "../constants/salesConstants.js";

export interface IDeal extends Document {
  title: string;
  leadId?: Types.ObjectId | null;
  contactId?: Types.ObjectId | null;
  owner: Types.ObjectId;
  service: string;
  dealValue: number;
  currency: string;
  stage: DealStage;
  probability: number;
  expectedCloseDate?: Date | null;
  actualClosedDate?: Date | null;
  description?: string;
  nextFollowupDate?: Date | null;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const dealSchema = new Schema<IDeal>(
  {
    title: {
      type: String,
      required: [true, "Deal title is required"],
      trim: true,
    },

    leadId: {
      type: Schema.Types.ObjectId,
      ref: "Lead",
      default: null,
    },

    contactId: {
      type: Schema.Types.ObjectId,
      ref: "Contact",
      default: null,
    },

    owner: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      required: [true, "Deal owner is required"],
    },

    service: {
      type: String,
      required: [true, "Service is required"],
      trim: true,
    },

    dealValue: {
      type: Number,
      required: [true, "Deal value is required"],
      min: [0, "Deal value must be non-negative"],
    },

    currency: {
      type: String,
      default: DEFAULT_CURRENCY,
      trim: true,
      uppercase: true,
    },

    stage: {
      type: String,
      enum: DEAL_STAGES,
      default: "Lead / Inquiry",
      required: true,
    },

    probability: {
      type: Number,
      min: [0, "Probability must be between 0 and 100"],
      max: [100, "Probability must be between 0 and 100"],
    },

    expectedCloseDate: {
      type: Date,
      default: null,
    },

    actualClosedDate: {
      type: Date,
      default: null,
    },

    description: {
      type: String,
      default: "",
      trim: true,
    },

    nextFollowupDate: {
      type: Date,
      default: null,
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
    },

    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Pre-save middleware to synchronize probability and closing dates with stage
dealSchema.pre("save", function () {
  if (this.stage === "Won") {
    this.probability = 100;
    if (!this.actualClosedDate) {
      this.actualClosedDate = new Date();
    }
  } else if (this.stage === "Lost") {
    this.probability = 0;
    if (!this.actualClosedDate) {
      this.actualClosedDate = new Date();
    }
  } else {
    // Open deal
    if (this.probability === undefined || this.probability === null) {
      this.probability = STAGE_PROBABILITIES[this.stage] ?? 10;
    }
    // If transitioning back to an open stage from won/lost, reset actualClosedDate
    if (this.isModified("stage") && this.actualClosedDate) {
      this.actualClosedDate = null;
    }
  }
});

dealSchema.index({ owner: 1 });
dealSchema.index({ stage: 1 });
dealSchema.index({ expectedCloseDate: 1 });
dealSchema.index({ actualClosedDate: 1 });
dealSchema.index({ service: 1 });
dealSchema.index({ leadId: 1 });
dealSchema.index({ contactId: 1 });
dealSchema.index({ createdAt: -1 });

export const Deal: Model<IDeal> =
  (mongoose.models.Deal as Model<IDeal>) ||
  mongoose.model<IDeal>("Deal", dealSchema);

export default Deal;

