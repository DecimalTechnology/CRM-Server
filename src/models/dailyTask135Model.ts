import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type DailyTask135Priority = "major" | "medium" | "low";
export type DailyTaskProgress = 0 | 25 | 50 | 75 | 100;
export type DayReviewStatus = "Open" | "Closed";

export interface IDailyTask135 extends Document {
  user: Types.ObjectId;
  userName?: string | null;
  date: string; // Format: "YYYY-MM-DD"
  plannedDate?: string | null;
  priority: DailyTask135Priority;
  title: string;
  description: string;
  completed: boolean;
  completedAt?: Date | null;
  progressPercentage: DailyTaskProgress;
  isCarriedForward: boolean;
  originalTaskId?: Types.ObjectId | null;
  carriedForwardFrom?: string | null;
  dayReviewStatus: DayReviewStatus;
  order: number;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const dailyTask135Schema = new Schema<IDailyTask135>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      required: [true, "User is required for daily task"],
      index: true,
    },
    userName: {
      type: String,
      default: null,
      trim: true,
    },
    date: {
      type: String,
      required: [true, "Date is required (YYYY-MM-DD)"],
      trim: true,
      index: true,
    },
    plannedDate: {
      type: String,
      default: null,
      trim: true,
    },
    priority: {
      type: String,
      enum: {
        values: ["major", "medium", "low"],
        message: "{VALUE} is not a valid 1-3-5 priority (major, medium, low)",
      },
      required: [true, "Priority is required"],
    },
    title: {
      type: String,
      required: [true, "Task title is required"],
      trim: true,
      maxlength: [300, "Task title cannot exceed 300 characters"],
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: [2000, "Description cannot exceed 2000 characters"],
    },
    completed: {
      type: Boolean,
      default: false,
      index: true,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    progressPercentage: {
      type: Number,
      enum: {
        values: [0, 25, 50, 75, 100],
        message: "{VALUE} is not an allowed progress percentage (0, 25, 50, 75, 100)",
      },
      default: 0,
      index: true,
    },
    isCarriedForward: {
      type: Boolean,
      default: false,
      index: true,
    },
    originalTaskId: {
      type: Schema.Types.ObjectId,
      ref: "DailyTask135",
      default: null,
    },
    carriedForwardFrom: {
      type: String,
      default: null,
      trim: true,
    },
    dayReviewStatus: {
      type: String,
      enum: ["Open", "Closed"],
      default: "Open",
      index: true,
    },
    order: {
      type: Number,
      default: 0,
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

// High performance compound indexes
dailyTask135Schema.index({ user: 1, date: 1, priority: 1, order: 1 });
dailyTask135Schema.index({ user: 1, date: 1, completed: 1 });
dailyTask135Schema.index({ user: 1, date: 1, progressPercentage: 1 });
dailyTask135Schema.index({ user: 1, date: 1, originalTaskId: 1 });
dailyTask135Schema.index({ date: 1 });

// Ensure plannedDate defaults to date if missing
dailyTask135Schema.pre("save", function () {
  if (!this.plannedDate) {
    this.plannedDate = this.date;
  }
});

export const DailyTask135: Model<IDailyTask135> =
  (mongoose.models.DailyTask135 as Model<IDailyTask135>) ||
  mongoose.model<IDailyTask135>("DailyTask135", dailyTask135Schema);

// ==========================================
// Daily Day 1-3-5 Review Model (Day Status & Summary)
// ==========================================
export interface IDailyDay135ReviewSummary {
  totalTasks: number;
  completedTasks: number;
  partiallyCompletedTasks: number;
  notDoneTasks: number;
  movedToTomorrowCount: number;
  remainingIncompleteCount: number;
}

export interface IDailyDay135Review extends Document {
  user: Types.ObjectId;
  userName?: string | null;
  date: string; // YYYY-MM-DD
  dayReviewStatus: DayReviewStatus;
  startedAt?: Date | null;
  closedAt?: Date | null;
  summary?: IDailyDay135ReviewSummary | null;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const dailyDay135ReviewSchema = new Schema<IDailyDay135Review>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      required: [true, "User is required for day review"],
      index: true,
    },
    userName: {
      type: String,
      default: null,
      trim: true,
    },
    date: {
      type: String,
      required: [true, "Date is required (YYYY-MM-DD)"],
      trim: true,
      index: true,
    },
    dayReviewStatus: {
      type: String,
      enum: ["Open", "Closed"],
      default: "Open",
      index: true,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    closedAt: {
      type: Date,
      default: null,
    },
    summary: {
      totalTasks: { type: Number, default: 0 },
      completedTasks: { type: Number, default: 0 },
      partiallyCompletedTasks: { type: Number, default: 0 },
      notDoneTasks: { type: Number, default: 0 },
      movedToTomorrowCount: { type: Number, default: 0 },
      remainingIncompleteCount: { type: Number, default: 0 },
    },
    notes: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

dailyDay135ReviewSchema.index({ user: 1, date: 1 }, { unique: true });

export const DailyDay135Review: Model<IDailyDay135Review> =
  (mongoose.models.DailyDay135Review as Model<IDailyDay135Review>) ||
  mongoose.model<IDailyDay135Review>("DailyDay135Review", dailyDay135ReviewSchema);

export default DailyTask135;
