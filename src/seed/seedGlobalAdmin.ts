import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { Admin, type IAdmin } from "../models/adminModel.js";
import { connectDB } from "../config/connectDB.js";

export const GLOBAL_ADMIN_DATA = {
  name: "Shishir Surendran",
  email: "shishirsurendran@gmail.com",
  plainPassword: "12345",
  role: "super_admin" as const,
  status: "active" as const,
  permissions: {
    manageUsers: true,
    createAccounts: true,
    editAccounts: true,
    deleteAccounts: true,
    assignAccounts: true,
    viewReports: true,
  },
};

export const seedGlobalAdmin = async (): Promise<IAdmin> => {
  console.log("🌱 Seeding Global Admin...");

  const hashedPassword = await bcrypt.hash(GLOBAL_ADMIN_DATA.plainPassword, 10);

  const existingAdmin = await Admin.findOne({
    email: GLOBAL_ADMIN_DATA.email,
  }).select("+password");

  if (existingAdmin) {
    console.log(`ℹ️ Global Admin already exists: ${GLOBAL_ADMIN_DATA.email}. Updating details...`);
    existingAdmin.name = GLOBAL_ADMIN_DATA.name;
    existingAdmin.password = hashedPassword;
    existingAdmin.role = GLOBAL_ADMIN_DATA.role;
    existingAdmin.status = GLOBAL_ADMIN_DATA.status;
    existingAdmin.permissions = GLOBAL_ADMIN_DATA.permissions;
    existingAdmin.createdBy = null;
    await existingAdmin.save();

    console.log(`✅ Global Admin updated successfully (${existingAdmin._id})`);
    return existingAdmin;
  }

  const newAdmin = await Admin.create({
    name: GLOBAL_ADMIN_DATA.name,
    email: GLOBAL_ADMIN_DATA.email,
    password: hashedPassword,
    role: GLOBAL_ADMIN_DATA.role,
    status: GLOBAL_ADMIN_DATA.status,
    createdBy: null,
    permissions: GLOBAL_ADMIN_DATA.permissions,
  });

  console.log(`✅ Created Global Admin: ${newAdmin.name} (${newAdmin.email}) with ID: ${newAdmin._id}`);
  return newAdmin;
};

// Standalone execution support
if (process.argv[1]?.includes("seedGlobalAdmin")) {
  (async () => {
    try {
      await connectDB();
      await seedGlobalAdmin();
    } catch (error) {
      console.error("❌ Failed to seed global admin:", error);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
      console.log("🔌 Database connection closed.");
      process.exit(process.exitCode || 0);
    }
  })();
}

export default seedGlobalAdmin;
