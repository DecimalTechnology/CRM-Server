import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

// ==================== INTERFACES ====================

export interface IAdminPermissions {
  manageUsers: boolean;
  createAccounts: boolean;
  editAccounts: boolean;
  deleteAccounts: boolean;
  assignAccounts: boolean;
  viewReports: boolean;
}

export type AdminRole = "super_admin" | "sub_admin";
export type AdminStatus = "pending" | "active" | "suspended";

export interface IAdmin extends Document {
  name: string;
  email: string;
  password?: string | null;
  role: AdminRole;
  createdBy?: Types.ObjectId | null;
  permissions: IAdminPermissions;
  status: AdminStatus;
  createdAt: Date;
  updatedAt: Date;
}

// ==================== SCHEMA DEFINITION ====================

const adminSchema = new Schema<IAdmin>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      select: false,
      default: null,
    },

    role: {
      type: String,
      enum: ["super_admin", "sub_admin"],
      default: "sub_admin",
      required: true,
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },

    permissions: {
      manageUsers: { type: Boolean, default: false },
      createAccounts: { type: Boolean, default: false },
      editAccounts: { type: Boolean, default: true },
      deleteAccounts: { type: Boolean, default: false },
      assignAccounts: { type: Boolean, default: false },
      viewReports: { type: Boolean, default: true },
    },

    status: {
      type: String,
      enum: ["pending", "active", "suspended"],
      default: "pending",
    },
  },
  { timestamps: true }
);

// Unique email within a company
adminSchema.index(
  { companyId: 1, email: 1 },
  { unique: true }
);

export const Admin: Model<IAdmin> =
  (mongoose.models.Admin as Model<IAdmin>) ||
  mongoose.model<IAdmin>("Admin", adminSchema);

export default Admin;
