import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import {
  CALL_TYPES,
  CALL_STATUSES,
  CALL_REMINDERS,
  CALL_PURPOSES,
  CALL_RESULTS,
  CALL_FOR_TYPES,
  type CallType,
  type CallStatus,
  type CallReminder,
  type CallPurpose,
  type CallResult,
  type CallForType,
} from "../constants/callConstants.js";

export interface ICall extends Document {
  callFor: CallForType;
  relatedId?: Types.ObjectId | null;
  relatedName?: string | null;
  callType: CallType;
  callStatus: CallStatus;
  callStartTime: Date;
  callStartTimeStr?: string | null;
  callDuration: number; // total duration in seconds
  callDurationMinutes: number;
  callDurationSeconds: number;
  callOwner: Types.ObjectId;
  callOwnerName?: string | null;
  subject: string;
  reminder: CallReminder;
  callPurpose?: CallPurpose | string | null;
  callResult?: CallResult | string | null;
  notes: string;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const callSchema = new Schema<ICall>(
  {
    callFor: {
      type: String,
      enum: CALL_FOR_TYPES,
      default: "Lead",
      required: true,
    },

    relatedId: {
      type: Schema.Types.ObjectId,
      default: null,
    },

    relatedName: {
      type: String,
      default: null,
      trim: true,
    },

    callType: {
      type: String,
      enum: CALL_TYPES,
      default: "Outbound",
      required: true,
    },

    callStatus: {
      type: String,
      enum: CALL_STATUSES,
      default: "Scheduled",
      required: true,
    },

    callStartTime: {
      type: Date,
      required: [true, "Call start date and time is required"],
    },

    callStartTimeStr: {
      type: String,
      default: null,
      trim: true,
    },

    callDuration: {
      type: Number,
      default: 0,
      min: 0,
    },

    callDurationMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },

    callDurationSeconds: {
      type: Number,
      default: 0,
      min: 0,
      max: 59,
    },

    callOwner: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      required: [true, "Call owner is required"],
    },

    callOwnerName: {
      type: String,
      default: null,
      trim: true,
    },

    subject: {
      type: String,
      required: [true, "Call subject is required"],
      trim: true,
    },

    reminder: {
      type: String,
      enum: CALL_REMINDERS,
      default: "None",
      required: true,
    },

    callPurpose: {
      type: String,
      default: "Follow-up",
      trim: true,
    },

    callResult: {
      type: String,
      default: null,
      trim: true,
    },

    notes: {
      type: String,
      default: "",
      trim: true,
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

// High-performance compound indexes for search, dashboard, calendar, and lead/contact history
callSchema.index({ callOwner: 1, callStartTime: 1 });
callSchema.index({ callFor: 1, relatedId: 1 });
callSchema.index({ callStatus: 1 });
callSchema.index({ callStartTime: 1 });
callSchema.index({ createdAt: -1 });

export const Call: Model<ICall> =
  (mongoose.models.Call as Model<ICall>) ||
  mongoose.model<ICall>("Call", callSchema);

export default Call;

