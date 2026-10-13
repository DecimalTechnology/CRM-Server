import mongoose, { Schema, Document } from "mongoose";

// ==================== INTERFACES ====================

export type GymStatus = "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED";

export interface IGPSLocation {
  latitude: number;
  longitude: number;
}

export interface IGeoJSONPoint {
  type: "Point";
  coordinates: [number, number]; // [longitude, latitude]
}

export interface IOpeningHour {
  day: string;
  open: string;
  close: string;
  isClosed?: boolean;
}

export interface IGym extends Document {
  // Mandatory Information
  provider?: mongoose.Types.ObjectId;
  gymName: string;
  address: string;
  city: string;
  gpsLocation: IGPSLocation;
  location?: IGeoJSONPoint;
  phoneNumber: string;
  dayPassPrice: number;

  // Optional Information
  description?: string;
  photos?: string[];
  facilities?: string[];
  openingHours?: IOpeningHour[];
  holidayDates?: Date[];

  // Internal Information (hidden from public responses by default via select: false)
  monthlyMembershipPrice?: number;

  // Status & System Flags
  status: GymStatus;
  isApproved: boolean;
  isActive: boolean;
  isDeleted: boolean;

  createdAt: Date;
  updatedAt: Date;
}

// ==================== SUB-SCHEMAS ====================

const gpsLocationSchema = new Schema<IGPSLocation>(
  {
    latitude: {
      type: Number,
      required: [true, "Latitude is required"],
    },
    longitude: {
      type: Number,
      required: [true, "Longitude is required"],
    },
  },
  { _id: false }
);

const geoJSONPointSchema = new Schema<IGeoJSONPoint>(
  {
    type: {
      type: String,
      enum: ["Point"],
      default: "Point",
      required: true,
    },
    coordinates: {
      type: [Number], // [longitude, latitude]
      required: true,
    },
  },
  { _id: false }
);

const openingHourSchema = new Schema<IOpeningHour>(
  {
    day: {
      type: String,
      trim: true,
      required: [true, "Day is required"],
    },
    open: {
      type: String,
      trim: true,
      required: [true, "Opening time is required"],
    },
    close: {
      type: String,
      trim: true,
      required: [true, "Closing time is required"],
    },
    isClosed: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false }
);

// ==================== MAIN GYM SCHEMA ====================

const gymSchema = new Schema<IGym>(
  {
    // ---------------- MANDATORY INFORMATION ----------------
    provider: {
      type: Schema.Types.ObjectId,
      ref: "Provider",
      index: true,
    },
    gymName: {
      type: String,
      required: [true, "Gym name is required"],
      trim: true,
    },
    address: {
      type: String,
      required: [true, "Address is required"],
      trim: true,
    },
    city: {
      type: String,
      required: [true, "City is required"],
      trim: true,
      index: true,
    },
    gpsLocation: {
      type: gpsLocationSchema,
      required: [true, "GPS location (latitude and longitude) is required"],
    },
    location: {
      type: geoJSONPointSchema,
      index: "2dsphere",
    },
    phoneNumber: {
      type: String,
      required: [true, "Phone number is required"],
      trim: true,
    },
    dayPassPrice: {
      type: Number,
      required: [true, "Day-pass price is required"],
      min: [0, "Day-pass price cannot be negative"],
    },

    // ---------------- OPTIONAL INFORMATION ----------------
    description: {
      type: String,
      trim: true,
      default: "",
    },
    photos: {
      type: [String],
      default: [],
    },
    facilities: {
      type: [String],
      default: [],
    },
    openingHours: {
      type: [openingHourSchema],
      default: [],
    },
    holidayDates: {
      type: [Date],
      default: [],
    },

    // ---------------- INTERNAL INFORMATION ----------------
    monthlyMembershipPrice: {
      type: Number,
      min: [0, "Monthly membership price cannot be negative"],
      select: false,
    },

    // ---------------- STATUS & CONTROL FLAGS ----------------
    status: {
      type: String,
      enum: ["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED"],
      default: "DRAFT",
      index: true,
    },
    isApproved: {
      type: Boolean,
      default: false,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Sync 2dsphere GeoJSON location & isApproved status before save
gymSchema.pre("save", function () {
  this.isApproved = this.status === "APPROVED";
  if (
    this.gpsLocation &&
    typeof this.gpsLocation.latitude === "number" &&
    typeof this.gpsLocation.longitude === "number"
  ) {
    this.location = {
      type: "Point",
      coordinates: [this.gpsLocation.longitude, this.gpsLocation.latitude],
    };
  }
});

export const Gym = mongoose.model<IGym>("Gym", gymSchema);
export default Gym;