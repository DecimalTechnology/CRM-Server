import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import {
  MEETING_STATUSES,
  MEETING_REPEAT_TYPES,
  MEETING_REMINDER_OPTIONS,
  MEETING_RELATED_TYPES,
  type MeetingStatus,
  type MeetingRepeatType,
  type MeetingReminderOption,
  type MeetingRelatedType,
} from "../constants/meetingConstants.js";

export interface IMeeting extends Document {
  title: string;
  location: string;
  allDay: boolean;
  from: Date;
  to: Date;
  fromTime?: string | null;
  toTime?: string | null;
  host: Types.ObjectId;
  hostName?: string | null;
  participants: string[];
  relatedType: MeetingRelatedType;
  relatedId?: Types.ObjectId | null;
  relatedName?: string | null;
  addRelatedAsParticipant: boolean;
  repeat: MeetingRepeatType;
  reminder: MeetingReminderOption;
  description: string;
  status: MeetingStatus;
  outcomeNotes?: string | null;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const meetingSchema = new Schema<IMeeting>(
  {
    title: {
      type: String,
      default: "Client Meeting",
      trim: true,
    },

    location: {
      type: String,
      default: "",
      trim: true,
    },

    allDay: {
      type: Boolean,
      default: false,
    },

    from: {
      type: Date,
      required: [true, "Meeting start date and time (From) is required"],
    },

    to: {
      type: Date,
      required: [true, "Meeting end date and time (To) is required"],
    },

    fromTime: {
      type: String,
      default: null,
      trim: true,
    },

    toTime: {
      type: String,
      default: null,
      trim: true,
    },

    host: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      required: [true, "Meeting Host is required"],
    },

    hostName: {
      type: String,
      default: null,
      trim: true,
    },

    participants: {
      type: [String],
      default: [],
    },

    relatedType: {
      type: String,
      enum: MEETING_RELATED_TYPES,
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

    addRelatedAsParticipant: {
      type: Boolean,
      default: true,
    },

    repeat: {
      type: String,
      enum: MEETING_REPEAT_TYPES,
      default: "None",
      required: true,
    },

    reminder: {
      type: String,
      enum: MEETING_REMINDER_OPTIONS,
      default: "None",
      required: true,
    },

    description: {
      type: String,
      default: "",
      trim: true,
    },

    status: {
      type: String,
      enum: MEETING_STATUSES,
      default: "Scheduled",
      required: true,
    },

    outcomeNotes: {
      type: String,
      default: null,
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

// High-performance compound indexes for calendar, listing, host filtering, and related entity lookup
meetingSchema.index({ host: 1, from: 1 });
meetingSchema.index({ relatedType: 1, relatedId: 1 });
meetingSchema.index({ status: 1 });
meetingSchema.index({ from: 1, to: 1 });
meetingSchema.index({ createdAt: -1 });

export const Meeting: Model<IMeeting> =
  (mongoose.models.Meeting as Model<IMeeting>) ||
  mongoose.model<IMeeting>("Meeting", meetingSchema);

export default Meeting;

