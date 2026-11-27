import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { Admin, type IAdmin } from "../models/adminModel.js";
import { connectDB } from "../config/connectDB.js";
import { seedGlobalAdmin } from "./seedGlobalAdmin.js";

export interface SubAdminSeedItem {
  name: string;
  email: string;
  plainPassword: string;
  role: "sub_admin";
  status: "active";
  permissions: {
    manageUsers: boolean;
    createAccounts: boolean;
    editAccounts: boolean;
    deleteAccounts: boolean;
    assignAccounts: boolean;
    viewReports: boolean;
  };
}

export const FIVE_SUB_ADMINS: SubAdminSeedItem[] = [
  {
    name: "Adarsh",
    email: "adarsh@decimalcrm.com",
    plainPassword: "12345",
    role: "sub_admin",
    status: "active",
    permissions: {
      manageUsers: true,
      createAccounts: true,
      editAccounts: true,
      deleteAccounts: false,
      assignAccounts: true,
      viewReports: true,
    },
  },
  {
    name: "Monisha",
    email: "monisha@decimalcrm.com",
    plainPassword: "12345",
    role: "sub_admin",
    status: "active",
    permissions: {
      manageUsers: true,
      createAccounts: true,
      editAccounts: true,
      deleteAccounts: false,
      assignAccounts: true,
      viewReports: true,
    },
  },
  {
    name: "Reshma",
    email: "reshma@decimalcrm.com",
    plainPassword: "12345",
    role: "sub_admin",
    status: "active",
    permissions: {
      manageUsers: true,
      createAccounts: true,
      editAccounts: true,
      deleteAccounts: false,
      assignAccounts: true,
      viewReports: true,
    },
  },
  {
    name: "Umesh",
    email: "umesh@decimalcrm.com",
    plainPassword: "12345",
    role: "sub_admin",
    status: "active",
    permissions: {
      manageUsers: true,
      createAccounts: true,
      editAccounts: true,
      deleteAccounts: false,
      assignAccounts: true,
      viewReports: true,
    },
  },
  {
    name: "Sebastian",
    email: "sebastian@decimalcrm.com",
    plainPassword: "12345",
    role: "sub_admin",
    status: "active",
    permissions: {
      manageUsers: true,
      createAccounts: true,
      editAccounts: true,
      deleteAccounts: false,
      assignAccounts: true,
      viewReports: true,
    },
  },
];

/**
 * Seeds all 5 Sub Admins and returns the primary Sub Admin for downstream relational seeding
 */
export const seedSubAdmin = async (creatorAdmin?: IAdmin | null): Promise<IAdmin> => {
  console.log("🌱 Seeding 5 Sub Admins (Adarsh, Monisha, Reshma, Umesh, Sebastian)...");

  // Find or seed the creator (Shishir Surendran)
  let creator = creatorAdmin;
  if (!creator) {
    creator = await Admin.findOne({ email: "shishirsurendran@gmail.com" });
    if (!creator) {
      creator = await seedGlobalAdmin();
    }
  }

  const seededAdmins: IAdmin[] = [];

  // Also check if legacy adarshjithu10@gmail.com exists, update its name to "Adarsh"
  const legacyAdarsh = await Admin.findOne({ email: "adarshjithu10@gmail.com" });
  if (legacyAdarsh) {
    legacyAdarsh.name = "Adarsh";
    await legacyAdarsh.save();
  }

  for (const item of FIVE_SUB_ADMINS) {
    const hashedPassword = await bcrypt.hash(item.plainPassword, 10);

    const existing = await Admin.findOne({ email: item.email }).select("+password");

    if (existing) {
      console.log(`ℹ️  Sub Admin already exists: ${item.email}. Updating details...`);
      existing.name = item.name;
      existing.password = hashedPassword;
      existing.role = item.role;
      existing.status = item.status;
      existing.permissions = item.permissions;
      existing.createdBy = creator._id as mongoose.Types.ObjectId;
      await existing.save();

      console.log(`✅ Sub Admin updated: ${existing.name} (${existing.email})`);
      seededAdmins.push(existing);
    } else {
      const created = await Admin.create({
        name: item.name,
        email: item.email,
        password: hashedPassword,
        role: item.role,
        status: item.status,
        createdBy: creator._id,
        permissions: item.permissions,
      });

      console.log(`✅ Sub Admin created: ${created.name} (${created.email})`);
      seededAdmins.push(created);
    }
  }

  // Return primary sub admin (Adarsh)
  return seededAdmins[0] || legacyAdarsh!;
};

// Standalone execution support
const isDirectExecution =
  process.argv[1]?.includes("seedSubAdmin.js") ||
  process.argv[1]?.includes("seedSubAdmin.ts");

if (isDirectExecution) {
  (async () => {
    try {
      await connectDB();
      await seedSubAdmin();
    } catch (error) {
      console.error("❌ Failed to seed sub admins:", error);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
      console.log("🔌 Database connection closed.");
      process.exit(process.exitCode || 0);
    }
  })();
}

export default seedSubAdmin;
