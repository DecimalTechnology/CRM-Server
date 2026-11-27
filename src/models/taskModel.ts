import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import {
  TASK_TYPES,
  TASK_STATUSES,
  TASK_PRIORITIES,
  RELATED_TYPES,
  type TaskType,
  type TaskStatus,
  type TaskPriority,
  type RelatedType,
} from "../constants/taskConstants.js";

export interface ITask extends Document {
  title: string;
  description: string;
  taskType: TaskType;
  relatedType: RelatedType;
  relatedId?: Types.ObjectId | null;
  assignedTo: Types.ObjectId;
  assignedBy: Types.ObjectId;
  dueAt: Date;
  priority: TaskPriority;
  status: TaskStatus;
  completionNotes?: string | null;
  rejectionReason?: string | null;
  completedAt?: Date | null;
  rejectedAt?: Date | null;
  assignmentVersion: number;

  // Zoho CRM Reminder Fields
  reminderEnabled: boolean;
  reminderType: "popup" | "email" | "both";
  reminderAt?: Date | null;
  reminderTime?: string | null;

  // Zoho CRM Repeat / Recurrence Fields
  repeatEnabled: boolean;
  repeatFrequency?: "Daily" | "Weekly" | "Monthly" | "Yearly" | null;
  repeatInterval?: number;
  repeatDays?: string[];
  repeatEnds?: "Never" | "After" | "On" | null;
  repeatCount?: number | null;
  repeatUntil?: Date | null;

  // Contact / Lead Name lookup
  contactName?: string | null;
  contactId?: Types.ObjectId | null;

  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const taskSchema = new Schema<ITask>(
  {
    title: {
      type: String,
      required: [true, "Task title is required"],
      trim: true,
    },

    description: {
      type: String,
      required: [true, "Task description is required"],
      trim: true,
    },

    taskType: {
      type: String,
      enum: TASK_TYPES,
      required: [true, "Task type is required"],
      default: "Follow-up",
    },

    relatedType: {
      type: String,
      enum: RELATED_TYPES,
      default: "General",
      required: true,
    },

    relatedId: {
      type: Schema.Types.ObjectId,
      default: null,
    },

    assignedTo: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      required: [true, "Assigned employee is required"],
    },

    assignedBy: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      required: [true, "Assigner is required"],
    },

    dueAt: {
      type: Date,
      required: [true, "Due date and time are required"],
    },

    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      default: "Medium",
      required: true,
    },

    status: {
      type: String,
      enum: TASK_STATUSES,
      default: "Pending",
      required: true,
    },

    completionNotes: {
      type: String,
      default: null,
      trim: true,
    },

    rejectionReason: {
      type: String,
      default: null,
      trim: true,
    },

    completedAt: {
      type: Date,
      default: null,
    },

    rejectedAt: {
      type: Date,
      default: null,
    },

    assignmentVersion: {
      type: Number,
      default: 1,
      min: 1,
    },

    // Zoho CRM Reminder Fields
    reminderEnabled: {
      type: Boolean,
      default: false,
    },

    reminderType: {
      type: String,
      enum: ["popup", "email", "both"],
      default: "both",
    },

    reminderAt: {
      type: Date,
      default: null,
    },

    reminderTime: {
      type: String,
      default: null,
      trim: true,
    },

    // Zoho CRM Repeat / Recurrence Fields
    repeatEnabled: {
      type: Boolean,
      default: false,
    },

    repeatFrequency: {
      type: String,
      enum: ["Daily", "Weekly", "Monthly", "Yearly", null],
      default: null,
    },

    repeatInterval: {
      type: Number,
      default: 1,
      min: 1,
    },

    repeatDays: {
      type: [String],
      default: [],
    },

    repeatEnds: {
      type: String,
      enum: ["Never", "After", "On", null],
      default: "Never",
    },

    repeatCount: {
      type: Number,
      default: null,
    },

    repeatUntil: {
      type: Date,
      default: null,
    },

    // Contact / Lead Name lookup
    contactName: {
      type: String,
      default: null,
      trim: true,
    },

    contactId: {
      type: Schema.Types.ObjectId,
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

// Indexes for high-performance dashboard, filters, and notification queries
taskSchema.index({ assignedTo: 1 });
taskSchema.index({ status: 1 });
taskSchema.index({ dueAt: 1 });
taskSchema.index({ relatedType: 1, relatedId: 1 });
taskSchema.index({ createdAt: -1 });

export const Task: Model<ITask> =
  (mongoose.models.Task as Model<ITask>) ||
  mongoose.model<ITask>("Task", taskSchema);

export default Task;

