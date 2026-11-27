import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import { TASK_ACTIONS, type TaskAction } from "../constants/taskConstants.js";

export interface ITaskActivity extends Document {
  taskId: Types.ObjectId;
  action: TaskAction;
  performedBy: Types.ObjectId;
  previousValues?: Record<string, any> | null;
  newValues?: Record<string, any> | null;
  notes?: string;
  createdAt: Date;
}

const taskActivitySchema = new Schema<ITaskActivity>(
  {
    taskId: {
      type: Schema.Types.ObjectId,
      ref: "Task",
      required: true,
      index: true,
    },

    action: {
      type: String,
      enum: TASK_ACTIONS,
      required: true,
    },

    performedBy: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
    },

    previousValues: {
      type: Schema.Types.Mixed,
      default: null,
    },

    newValues: {
      type: Schema.Types.Mixed,
      default: null,
    },

    notes: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

taskActivitySchema.index({ taskId: 1, createdAt: -1 });

export const TaskActivity: Model<ITaskActivity> =
  (mongoose.models.TaskActivity as Model<ITaskActivity>) ||
  mongoose.model<ITaskActivity>("TaskActivity", taskActivitySchema);

export default TaskActivity;

