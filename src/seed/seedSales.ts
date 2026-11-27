import mongoose from "mongoose";
import { Admin } from "../models/adminModel.js";
import { Lead } from "../models/leadModel.js";
import { Contact } from "../models/contactModel.js";
import { SalesTarget } from "../models/salesTargetModel.js";
import { Deal } from "../models/dealModel.js";
import { connectDB } from "../config/connectDB.js";
import { STAGE_PROBABILITIES, DEFAULT_SERVICES } from "../constants/salesConstants.js";

export const seedSalesData = async () => {
  console.log("🌱 Seeding Sales Targets & Deals...");

  // Fetch admin and sub-admin
  const globalAdmin = await Admin.findOne({ role: "super_admin" });
  const subAdmin = await Admin.findOne({ role: "sub_admin" });

  if (!globalAdmin) {
    console.log("⚠️ No Global Admin found. Please run seedAll first.");
    return;
  }

  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth();

  const monthStart = new Date(Date.UTC(currentYear, currentMonth, 1, 0, 0, 0, 0));
  const monthEnd = new Date(Date.UTC(currentYear, currentMonth + 1, 0, 23, 59, 59, 999));

  // 1. Create or update Company-Wide Monthly Target
  const existingCompanyTarget = await SalesTarget.findOne({
    assignedTo: null,
    targetType: "Monthly",
    periodStart: monthStart,
  });

  if (!existingCompanyTarget) {
    await SalesTarget.create({
      targetType: "Monthly",
      targetAmount: 100000,
      assignedTo: null,
      periodStart: monthStart,
      periodEnd: monthEnd,
      createdBy: globalAdmin._id,
      updatedBy: globalAdmin._id,
      history: [
        {
          targetAmount: 100000,
          targetType: "Monthly",
          periodStart: monthStart,
          periodEnd: monthEnd,
          updatedBy: globalAdmin._id,
          updatedAt: new Date(),
          note: "Initial company target seeded",
        },
      ],
    });
    console.log("✅ Seeded Company Monthly Sales Target: AED 100,000");
  }

  // 2. Create or update Sub-Admin Monthly Target if sub-admin exists
  if (subAdmin) {
    const existingSubTarget = await SalesTarget.findOne({
      assignedTo: subAdmin._id,
      targetType: "Monthly",
      periodStart: monthStart,
    });

    if (!existingSubTarget) {
      await SalesTarget.create({
        targetType: "Monthly",
        targetAmount: 50000,
        assignedTo: subAdmin._id,
        periodStart: monthStart,
        periodEnd: monthEnd,
        createdBy: globalAdmin._id,
        updatedBy: globalAdmin._id,
        history: [
          {
            targetAmount: 50000,
            targetType: "Monthly",
            periodStart: monthStart,
            periodEnd: monthEnd,
            updatedBy: globalAdmin._id,
            updatedAt: new Date(),
            note: "Initial sub-admin target seeded",
          },
        ],
      });
      console.log(`✅ Seeded Sub-Admin Target for ${subAdmin.name}: AED 50,000`);
    }
  }

  // 3. Check if deals already exist
  const existingDealCount = await Deal.countDocuments();
  if (existingDealCount > 0) {
    console.log(`ℹ️ Deals collection already contains ${existingDealCount} deals. Skipping deal seed.`);
    return;
  }

  // Fetch some leads and contacts to link
  const leads = await Lead.find().limit(6);
  const contacts = await Contact.find().limit(6);

  const sampleDeals = [
    {
      title: "Enterprise ERP Portal & Website",
      leadId: leads[0]?._id || null,
      contactId: contacts[0]?._id || null,
      owner: globalAdmin._id,
      service: "Website Development",
      dealValue: 35000,
      stage: "Won" as const,
      probability: 100,
      expectedCloseDate: new Date(Date.UTC(currentYear, currentMonth, 10)),
      actualClosedDate: new Date(Date.UTC(currentYear, currentMonth, 12)),
      description: "Signed contract for custom web portal with cloud CMS.",
      createdBy: globalAdmin._id,
    },
    {
      title: "WhatsApp Cloud API Integration",
      leadId: leads[1]?._id || null,
      contactId: contacts[1]?._id || null,
      owner: subAdmin?._id || globalAdmin._id,
      service: "WhatsApp API",
      dealValue: 15000,
      stage: "Negotiation" as const,
      probability: 80,
      expectedCloseDate: new Date(Date.UTC(currentYear, currentMonth, 22)),
      description: "Customer service chatbot with automated ticketing.",
      nextFollowupDate: new Date(Date.UTC(currentYear, currentMonth, 18)),
      createdBy: globalAdmin._id,
    },
    {
      title: "SEO Annual Growth Campaign",
      leadId: leads[2]?._id || null,
      contactId: contacts[2]?._id || null,
      owner: globalAdmin._id,
      service: "SEO",
      dealValue: 18000,
      stage: "Proposal" as const,
      probability: 50,
      expectedCloseDate: new Date(Date.UTC(currentYear, currentMonth, 25)),
      description: "Technical audit, backlinks, and on-page optimization.",
      nextFollowupDate: new Date(Date.UTC(currentYear, currentMonth, 20)),
      createdBy: globalAdmin._id,
    },
    {
      title: "Cross-Platform Mobile Application",
      leadId: leads[3]?._id || null,
      contactId: contacts[3]?._id || null,
      owner: subAdmin?._id || globalAdmin._id,
      service: "Mobile Application",
      dealValue: 25000,
      stage: "Follow-up" as const,
      probability: 70,
      expectedCloseDate: new Date(Date.UTC(currentYear, currentMonth, 28)),
      description: "React Native iOS & Android app for client portal.",
      createdBy: subAdmin?._id || globalAdmin._id,
    },
    {
      title: "CRM Integration & DevOps Migration",
      leadId: leads[4]?._id || null,
      contactId: contacts[4]?._id || null,
      owner: globalAdmin._id,
      service: "Cloud & DevOps",
      dealValue: 12000,
      stage: "Lead / Inquiry" as const,
      probability: 10,
      expectedCloseDate: new Date(Date.UTC(currentYear, currentMonth, 30)),
      description: "Initial inquiry regarding AWS pipeline modernization.",
      createdBy: globalAdmin._id,
    },
    {
      title: "Social Ad Campaign Management",
      leadId: leads[5]?._id || null,
      contactId: contacts[5]?._id || null,
      owner: subAdmin?._id || globalAdmin._id,
      service: "Digital Marketing",
      dealValue: 8000,
      stage: "Lost" as const,
      probability: 0,
      expectedCloseDate: new Date(Date.UTC(currentYear, currentMonth, 8)),
      actualClosedDate: new Date(Date.UTC(currentYear, currentMonth, 9)),
      description: "Client decided to handle marketing in-house.",
      createdBy: globalAdmin._id,
    },
  ];

  for (const deal of sampleDeals) {
    await Deal.create(deal);
  }

  console.log(`✅ Seeded ${sampleDeals.length} deals successfully.`);
};

// Standalone execution support
if (process.argv[1]?.includes("seedSales")) {
  (async () => {
    try {
      await connectDB();
      await seedSalesData();
    } catch (err) {
      console.error("❌ Failed to seed sales data:", err);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
      console.log("🔌 Database connection closed.");
      process.exit(process.exitCode || 0);
    }
  })();
}

export default seedSalesData;
