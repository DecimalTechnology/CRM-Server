import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import { TARGET_TYPES, type TargetType } from "../constants/salesConstants.js";

export interface ISalesTargetHistory {
  targetAmount: number;
  targetType: TargetType;
  periodStart: Date;
  periodEnd: Date;
  updatedBy: Types.ObjectId;
  updatedAt: Date;
  note?: string;
}

export interface ISalesTarget extends Document {
  targetType: TargetType;
  targetAmount: number;
  assignedTo: Types.ObjectId | null; // null = Company-wide target
  periodStart: Date;
  periodEnd: Date;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId | null;
  history: ISalesTargetHistory[];
  createdAt: Date;
  updatedAt: Date;
}

const salesTargetHistorySchema = new Schema<ISalesTargetHistory>(
  {
    targetAmount: { type: Number, required: true, min: 0 },
    targetType: { type: String, enum: TARGET_TYPES, required: true },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: "Admin", required: true },
    updatedAt: { type: Date, default: Date.now },
    note: { type: String, default: "" },
  },
  { _id: false }
);

const salesTargetSchema = new Schema<ISalesTarget>(
  {
    targetType: {
      type: String,
      enum: TARGET_TYPES,
      required: true,
      default: "Monthly",
    },

    targetAmount: {
      type: Number,
      required: true,
      min: [0, "Target amount must be a non-negative number"],
    },

    assignedTo: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      default: null, // null represents company-wide target
    },

    periodStart: {
      type: Date,
      required: true,
    },

    periodEnd: {
      type: Date,
      required: true,
      validate: {
        validator: function (this: any, val: Date) {
          const start = this.periodStart;
          return !start || val >= start;
        },
        message: "periodEnd must be greater than or equal to periodStart",
      },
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

    history: {
      type: [salesTargetHistorySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate targets for the same owner (or company target if null), type, and periodStart
salesTargetSchema.index(
  { assignedTo: 1, targetType: 1, periodStart: 1 },
  { unique: true }
);

salesTargetSchema.index({ periodStart: 1, periodEnd: 1 });
salesTargetSchema.index({ targetType: 1 });

export const SalesTarget: Model<ISalesTarget> =
  (mongoose.models.SalesTarget as Model<ISalesTarget>) ||
  mongoose.model<ISalesTarget>("SalesTarget", salesTargetSchema);

export default SalesTarget;

