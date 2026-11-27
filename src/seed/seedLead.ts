import mongoose from "mongoose";
import Lead, { type LeadStage } from "../models/leadModel.js";
import { Admin, type IAdmin } from "../models/adminModel.js";
import { connectDB } from "../config/connectDB.js";
import { seedGlobalAdmin } from "./seedGlobalAdmin.js";
import { seedSubAdmin } from "./seedSubAdmin.js";

export interface ISeedLeadItem {
  firstName: string;
  lastName: string;
  company: string;
  email: string;
  phoneNumber: string;
  industry: string;
  leadSource: string;
  leadStatus: string;
  leadStage: LeadStage;
  notes: string;
  city: string;
  country: string;
  assignedToSubAdmin: boolean;
}

export const SEED_LEADS_DATA: ISeedLeadItem[] = [
  {
    firstName: "Midhun",
    lastName: "Vadavathi",
    company: "SADDLE",
    email: "midhun.v@saddle.ae",
    phoneNumber: "+971 4 398 7100",
    industry: "Hospital Medical Center",
    leadSource: "Cold Call",
    leadStatus: "Not Reachable",
    leadStage: "New Lead",
    notes: "Follow-up required after initial cold call for enterprise CRM deployment across Dubai branches.",
    city: "Dubai",
    country: "UAE",
    assignedToSubAdmin: true,
  },
  {
    firstName: "Yaser",
    lastName: "Malik",
    company: "Great Homes, Real estate One",
    email: "yaser.malik@greathomes.com",
    phoneNumber: "+971 4 456 2201",
    industry: "Real Estate",
    leadSource: "Web Download",
    leadStatus: "Not Reachable",
    leadStage: "New Lead",
    notes: "Inquired about multi-unit real estate lead tracking and property portal webhook sync.",
    city: "Dubai",
    country: "UAE",
    assignedToSubAdmin: true,
  },
  {
    firstName: "Azeem",
    lastName: "Ahmad",
    company: "Alphaconic Contracting LLC",
    email: "azeem.ahmad@alphaconic.ae",
    phoneNumber: "+971 4 883 4512",
    industry: "Facilities Management",
    leadSource: "Trade Show",
    leadStatus: "Not Reachable",
    leadStage: "Contacting",
    notes: "Construction contracting division requesting tender automation and subcontractor pipeline.",
    city: "Sharjah",
    country: "UAE",
    assignedToSubAdmin: true,
  },
  {
    firstName: "Remaz",
    lastName: "Nawajaa",
    company: "DuPod",
    email: "remaz.n@dupod.com",
    phoneNumber: "+971 4 219 9000",
    industry: "Large Enterprise",
    leadSource: "Employee Referral",
    leadStatus: "Contacted",
    leadStage: "Contacting",
    notes: "Prefab engineering company interested in workqueue automation and sales reporting.",
    city: "Dubai",
    country: "UAE",
    assignedToSubAdmin: true,
  },
  {
    firstName: "Siddharth",
    lastName: "Kandpile",
    company: "Evolve LLC FZ",
    email: "siddharth@evolvefz.com",
    phoneNumber: "+971 4 551 7622",
    industry: "ERP (Enterprise Resource Planning)",
    leadSource: "Advertisement",
    leadStatus: "Follow up",
    leadStage: "Qualification",
    notes: "ERP integration evaluation for GCC client base. Needs API sync with custom backoffice.",
    city: "Dubai",
    country: "UAE",
    assignedToSubAdmin: false,
  },
  {
    firstName: "Raj",
    lastName: "Sahai",
    company: "Luxury Retail",
    email: "raj.sahai@luxuryretail.ae",
    phoneNumber: "+971 4 331 4050",
    industry: "Ecommerce",
    leadSource: "Online Store",
    leadStatus: "Negotiation",
    leadStage: "Negotiation",
    notes: "Luxury brand omnichannel boutique pipeline management and VIP client onboarding.",
    city: "Dubai",
    country: "UAE",
    assignedToSubAdmin: true,
  },
  {
    firstName: "Sankar",
    lastName: "Viswanath",
    company: "Swiss Corporation for Design & Technology LLC",
    email: "sankar.v@swisscorptech.ch",
    phoneNumber: "+41 22 715 3000",
    industry: "ASP (Application Service Provider)",
    leadSource: "External Referral",
    leadStatus: "Qualified",
    leadStage: "Qualification",
    notes: "Swiss precision technology branch setup in Dubai Internet City looking for enterprise plan.",
    city: "Geneva",
    country: "Switzerland",
    assignedToSubAdmin: false,
  },
  {
    firstName: "Tom Fonti",
    lastName: "Grzelak",
    company: "Fashion Division Azadea Group",
    email: "tom.grzelak@azadea.com",
    phoneNumber: "+971 4 286 1100",
    industry: "Small Medium Enterprise",
    leadSource: "Seminar Partner",
    leadStatus: "Contacted",
    leadStage: "Contacting",
    notes: "Apparel and retail concession management across mall outlets in Dubai and Abu Dhabi.",
    city: "Dubai",
    country: "UAE",
    assignedToSubAdmin: true,
  },
  {
    firstName: "Muhammad",
    lastName: "Ahmad",
    company: "Ideas Private Limited",
    email: "m.ahmad@ideaspl.pk",
    phoneNumber: "+971 4 772 1930",
    industry: "Business Setup Company",
    leadSource: "Sales Email",
    leadStatus: "Proposal Send",
    leadStage: "Proposal Sent",
    notes: "Corporate formation consultants looking for white-label client onboarding and tracking.",
    city: "Dubai",
    country: "UAE",
    assignedToSubAdmin: true,
  },
  {
    firstName: "Tariq",
    lastName: "Mansoor",
    company: "Gulf Logistics Hub",
    email: "tariq.m@gulflogisticshub.com",
    phoneNumber: "+971 4 602 9182",
    industry: "Facilities Management",
    leadSource: "Cold Call",
    leadStatus: "Not Reachable",
    leadStage: "New Lead",
    notes: "Warehousing inventory and fleet delivery workflow tracker with automated client notifications.",
    city: "Abu Dhabi",
    country: "UAE",
    assignedToSubAdmin: false,
  },
  {
    firstName: "Elena",
    lastName: "Rostova",
    company: "Nordic Retail Tech",
    email: "elena.r@nordicretailtech.se",
    phoneNumber: "+46 8 505 1200",
    industry: "Ecommerce",
    leadSource: "Web Download",
    leadStatus: "Qualified",
    leadStage: "Demo Scheduling",
    notes: "Automated kiosk and POS payment reconciliation integration for Scandinavian chain expansion.",
    city: "Stockholm",
    country: "Sweden",
    assignedToSubAdmin: false,
  },
  {
    firstName: "Vikram",
    lastName: "Oberoi",
    company: "Apex Hospitality Group",
    email: "vikram.o@apexhospitality.com",
    phoneNumber: "+971 4 366 8888",
    industry: "Hospital Medical Center",
    leadSource: "Partner",
    leadStatus: "Closed Deal",
    leadStage: "Closed Won",
    notes: "Luxury resort guest reservations and CRM loyalty program. Requesting 50 user licenses.",
    city: "Dubai",
    country: "UAE",
    assignedToSubAdmin: false,
  },
  {
    firstName: "Sarah",
    lastName: "Jenkins",
    company: "Horizon Media FZ",
    email: "sarah.j@horizonmedia.ae",
    phoneNumber: "+971 4 430 8710",
    industry: "ManagementISV",
    leadSource: "X (Twitter)",
    leadStatus: "Contacted",
    leadStage: "Contacting",
    notes: "Digital media buying and campaign influencer ROI dashboard for regional ad agency.",
    city: "Dubai",
    country: "UAE",
    assignedToSubAdmin: true,
  },
  {
    firstName: "Carlos",
    lastName: "Mendez",
    company: "Zenith Automotive Systems",
    email: "carlos.m@zenithauto.es",
    phoneNumber: "+34 91 768 2000",
    industry: "Automotive",
    leadSource: "Trade Show",
    leadStatus: "Demo To be Fixed",
    leadStage: "Demo Scheduling",
    notes: "Commercial fleet leasing and EV charging network administration with telemetry integration.",
    city: "Madrid",
    country: "Spain",
    assignedToSubAdmin: false,
  },
  {
    firstName: "Priya",
    lastName: "Patel",
    company: "Nova Healthcare Network",
    email: "priya.patel@novahealth.ae",
    phoneNumber: "+971 4 521 3400",
    industry: "Hospital Medical Center",
    leadSource: "Public Relations",
    leadStatus: "Qualified",
    leadStage: "Demo Completed",
    notes: "Multi-specialty outpatient clinic patient acquisition tracking and doctor schedule sync.",
    city: "Dubai",
    country: "UAE",
    assignedToSubAdmin: true,
  },
  {
    firstName: "Arthur",
    lastName: "Pendelton",
    company: "Sterling Wealth Management",
    email: "a.pendelton@sterlingwealth.co.uk",
    phoneNumber: "+44 20 7946 0991",
    industry: "Large Enterprise",
    leadSource: "Employee Referral",
    leadStatus: "Follow up",
    leadStage: "Negotiation",
    notes: "Private family office asset advisory and wealth reporting. High-touch client security required.",
    city: "London",
    country: "UK",
    assignedToSubAdmin: false,
  },
  {
    firstName: "Layla",
    lastName: "Al-Hashimi",
    company: "Emirates EduLearn Academy",
    email: "layla.h@edulearn.ae",
    phoneNumber: "+971 2 441 5500",
    industry: "Education Management",
    leadSource: "Web Download",
    leadStatus: "Contacted",
    leadStage: "Contacting",
    notes: "K-12 international school student admissions and inquiry funnel with automated WhatsApp follow-ups.",
    city: "Abu Dhabi",
    country: "UAE",
    assignedToSubAdmin: true,
  },
  {
    firstName: "Kevin",
    lastName: "O'Connor",
    company: "Emerald Cloud Solutions",
    email: "kevin.oc@emeraldcloud.ie",
    phoneNumber: "+353 1 496 0123",
    industry: "ASP (Application Service Provider)",
    leadSource: "Chat",
    leadStatus: "Not Reachable",
    leadStage: "Closed Los",
    notes: "AWS and Azure cloud migration consulting practice looking for automated quote generators.",
    city: "Dublin",
    country: "Ireland",
    assignedToSubAdmin: false,
  },
  {
    firstName: "Fatima",
    lastName: "Zahra",
    company: "Oasis Business Formations",
    email: "fatima.z@oasisformations.ae",
    phoneNumber: "+971 4 290 8811",
    industry: "Business Setup Company",
    leadSource: "Online Store",
    leadStatus: "Proposal Send",
    leadStage: "Proposal Sent",
    notes: "Mainland and IFZA company registration automated paperwork with multi-currency invoice support.",
    city: "Dubai",
    country: "UAE",
    assignedToSubAdmin: true,
  },
  {
    firstName: "Daniel",
    lastName: "Craighead",
    company: "OmniTech Global Solutions",
    email: "daniel.c@omnitechglobal.com",
    phoneNumber: "+1 415 555 0198",
    industry: "Large Enterprise",
    leadSource: "Web Research",
    leadStatus: "Demo Fixed",
    leadStage: "Demo Completed",
    notes: "Enterprise CRM and ERP synchronization for 500+ seat sales team across EMEA region.",
    city: "San Francisco",
    country: "USA",
    assignedToSubAdmin: false,
  },
];

export const seedLead = async (
  globalAdminUser?: IAdmin | null,
  subAdminUser?: IAdmin | null
) => {
  console.log("🌱 Seeding 20 Leads into Database...");

  // 1. Get or seed Global Admin
  let globalAdmin = globalAdminUser;
  if (!globalAdmin) {
    globalAdmin = await Admin.findOne({ email: "shishirsurendran@gmail.com" });
    if (!globalAdmin) {
      globalAdmin = await seedGlobalAdmin();
    }
  }

  // 2. Get or seed Sub Admin
  let subAdmin = subAdminUser;
  if (!subAdmin) {
    subAdmin = await Admin.findOne({ email: "adarshjithu10@gmail.com" });
    if (!subAdmin) {
      subAdmin = await seedSubAdmin(globalAdmin);
    }
  }

  const existingLeadCount = await Lead.countDocuments();
  if (existingLeadCount >= 20) {
    // Backfill / update existing leads with leadStage so existing DB documents have the new field
    let updatedCount = 0;
    for (const item of SEED_LEADS_DATA) {
      const res = await Lead.updateOne(
        { email: item.email },
        { $set: { leadStage: item.leadStage } }
      );
      if (res.modifiedCount > 0) {
        updatedCount += res.modifiedCount;
      }
    }
    await Lead.updateMany(
      {
        $or: [
          { leadStage: { $exists: false } },
          { leadStage: null },
          { leadStage: "" },
        ],
      } as any,
      { $set: { leadStage: "New Lead" } }
    );
    if (updatedCount > 0) {
      console.log(`🔄 Updated ${updatedCount} existing leads with lead stages.`);
    } else {
      console.log(`ℹ️ Database already contains ${existingLeadCount} leads with lead stages.`);
    }
    return await Lead.find().limit(20);
  }

  // Prepare documents
  const leadsToInsert = SEED_LEADS_DATA.map((item) => {
    const ownerId = item.assignedToSubAdmin ? subAdmin?._id : globalAdmin?._id;
    return {
      firstName: item.firstName,
      lastName: item.lastName,
      email: item.email,
      phoneNumber: item.phoneNumber,
      industry: item.industry,
      company: item.company,
      leadSource: item.leadSource,
      leadStatus: item.leadStatus,
      leadStage: item.leadStage,
      notes: item.notes,
      city: item.city,
      country: item.country,
      leadOwner: ownerId || globalAdmin?._id,
      createdBy: globalAdmin?._id,
    };
  });

  const inserted = await Lead.insertMany(leadsToInsert);
  console.log(`✅ Successfully seeded ${inserted.length} leads with lead stages into the database!`);
  return inserted;
};

// Standalone execution support
const isDirectExecution =
  process.argv[1]?.includes("seedLead.js") ||
  process.argv[1]?.includes("seedLead.ts");

if (isDirectExecution) {
  (async () => {
    try {
      await connectDB();
      await seedLead();
    } catch (error) {
      console.error("❌ Failed to seed leads:", error);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
      console.log("🔌 Database connection closed.");
      process.exit(process.exitCode || 0);
    }
  })();
}

export default seedLead;
