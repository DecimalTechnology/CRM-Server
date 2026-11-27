import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface ITaskNotification extends Document {
  taskId: Types.ObjectId;
  userId: Types.ObjectId;
  assignmentVersion: number;
  type: string;
  isDismissed: boolean;
  dismissedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const taskNotificationSchema = new Schema<ITaskNotification>(
  {
    taskId: {
      type: Schema.Types.ObjectId,
      ref: "Task",
      required: true,
      index: true,
    },

    userId: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
      index: true,
    },

    assignmentVersion: {
      type: Number,
      required: true,
      default: 1,
    },

    type: {
      type: String,
      default: "TASK_ASSIGNED",
      required: true,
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
  },
  {
    timestamps: true,
  }
);

// Compound unique index to prevent duplicate notifications for the same assignment event
taskNotificationSchema.index(
  { taskId: 1, userId: 1, assignmentVersion: 1, type: 1 },
  { unique: true }
);

taskNotificationSchema.index({ userId: 1, isDismissed: 1, createdAt: -1 });

export const TaskNotification: Model<ITaskNotification> =
  (mongoose.models.TaskNotification as Model<ITaskNotification>) ||
  mongoose.model<ITaskNotification>("TaskNotification", taskNotificationSchema);

export default TaskNotification;

