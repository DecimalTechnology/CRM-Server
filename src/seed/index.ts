import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import { connectDB } from "../config/connectDB.js";
import { seedGlobalAdmin } from "./seedGlobalAdmin.js";
import { seedSubAdmin } from "./seedSubAdmin.js";
import { seedLead } from "./seedLead.js";
import { seedContact } from "./seedContact.js";
import { seedSalesData } from "./seedSales.js";
import { seedTasksData } from "./seedTasks.js";

export const seedAll = async (options: { closeConnection?: boolean } = {}) => {
  const shouldClose = options.closeConnection ?? false;

  try {
    console.log(`
========================================
🚀 CRM Database Seeder
========================================
    `);

    // Connect to database if not already connected
    if (mongoose.connection.readyState !== 1) {
      await connectDB();
    }

    const globalAdmin = await seedGlobalAdmin();
    const subAdmin = await seedSubAdmin(globalAdmin);
    const leads = await seedLead(globalAdmin, subAdmin);
    const contacts = await seedContact(globalAdmin, subAdmin);
    await seedSalesData();
    await seedTasksData();

    console.log(`
========================================
🎉 SEEDING COMPLETE SUMMARY
- Global Admin   : ${globalAdmin.email} (${globalAdmin.role})
- Sub Admin      : ${subAdmin.email} (${subAdmin.role}) [Created by ${globalAdmin.name}]
- Leads Seeded   : ${leads ? leads.length : 0} leads in database
- Contacts Seeded: ${contacts ? contacts.length : 0} contacts in database
========================================
    `);

    return { globalAdmin, subAdmin, leads, contacts };
  } catch (error: any) {
    console.error("❌ Seeding Error:", error?.message || error);
    if (shouldClose) {
      process.exitCode = 1;
    }
    throw error;
  } finally {
    if (shouldClose) {
      await mongoose.disconnect();
      console.log("🔌 Database connection closed cleanly.");
      process.exit(process.exitCode || 0);
    }
  }
};

// Auto-run only if executed directly via CLI (e.g. npm run seed)
const isDirectCli =
  process.argv[1]?.includes("seed/index") ||
  process.argv[1]?.includes("seed\\index");

if (isDirectCli) {
  seedAll({ closeConnection: true });
}

export default seedAll;
