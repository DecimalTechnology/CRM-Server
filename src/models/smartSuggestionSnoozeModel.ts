import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type SuggestionSourceModule =
  | "task"
  | "meeting"
  | "call"
  | "daily_task_135"
  | "lead"
  | "deal"
  | "sales_target";

export interface ISmartSuggestionSnooze extends Document {
  user: Types.ObjectId;
  sourceModule: SuggestionSourceModule;
  recordId: string;
  snoozedUntil?: Date | null;
  isDismissed: boolean;
  dismissedAt?: Date | null;
  reason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const smartSuggestionSnoozeSchema = new Schema<ISmartSuggestionSnooze>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      required: [true, "User reference is required for snooze"],
      index: true,
    },
    sourceModule: {
      type: String,
      enum: ["task", "meeting", "call", "daily_task_135", "lead", "deal", "sales_target"],
      required: [true, "Source module is required"],
    },
    recordId: {
      type: String,
      required: [true, "Record ID is required"],
      trim: true,
    },
    snoozedUntil: {
      type: Date,
      default: null,
      index: true,
    },
    isDismissed: {
      type: Boolean,
      default: false,
      index: true,
    },
    dismissedAt: {
      type: Date,
      default: null,
    },
    reason: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index so a user has at most 1 active record per source module item
smartSuggestionSnoozeSchema.index(
  { user: 1, sourceModule: 1, recordId: 1 },
  { unique: true }
);

export const SmartSuggestionSnooze: Model<ISmartSuggestionSnooze> =
  (mongoose.models.SmartSuggestionSnooze as Model<ISmartSuggestionSnooze>) ||
  mongoose.model<ISmartSuggestionSnooze>("SmartSuggestionSnooze", smartSuggestionSnoozeSchema);

export default SmartSuggestionSnooze;
