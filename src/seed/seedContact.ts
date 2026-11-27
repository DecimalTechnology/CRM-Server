import mongoose from "mongoose";
import Contact, { type ContactType } from "../models/contactModel.js";
import Lead from "../models/leadModel.js";
import { Admin, type IAdmin } from "../models/adminModel.js";
import { connectDB } from "../config/connectDB.js";
import { seedLead } from "./seedLead.js";

// Specific job titles / designations matching company and industry of each lead
const DESIGNATIONS: Record<string, { designation: string; contactType: ContactType }> = {
  "midhun.v@saddle.ae": { designation: "Medical Director", contactType: "Prospect" },
  "yaser.malik@greathomes.com": { designation: "Managing Broker", contactType: "Prospect" },
  "azeem.ahmad@alphaconic.ae": { designation: "Project Director", contactType: "Prospect" },
  "remaz.n@dupod.com": { designation: "Head of Engineering", contactType: "Prospect" },
  "siddharth@evolvefz.com": { designation: "Chief Information Officer", contactType: "Prospect" },
  "raj.sahai@luxuryretail.ae": { designation: "VP of Omnichannel Sales", contactType: "Prospect" },
  "sankar.v@swisscorptech.ch": { designation: "Chief Technology Officer", contactType: "Partner" },
  "tom.grzelak@azadea.com": { designation: "Regional Retail Manager", contactType: "Prospect" },
  "m.ahmad@ideaspl.pk": { designation: "Managing Partner", contactType: "Prospect" },
  "tariq.m@gulflogisticshub.com": { designation: "Director of Logistics", contactType: "Prospect" },
  "elena.r@nordicretailtech.se": { designation: "VP of Global Expansion", contactType: "Prospect" },
  "vikram.o@apexhospitality.com": { designation: "Chief Executive Officer", contactType: "Customer" },
  "sarah.j@horizonmedia.ae": { designation: "Head of Digital Media", contactType: "Prospect" },
  "carlos.m@zenithauto.es": { designation: "Fleet Operations Director", contactType: "Prospect" },
  "priya.patel@novahealth.ae": { designation: "Clinical Operations Manager", contactType: "Prospect" },
  "a.pendelton@sterlingwealth.co.uk": { designation: "Senior Wealth Advisor", contactType: "Prospect" },
  "layla.h@edulearn.ae": { designation: "Director of Admissions", contactType: "Prospect" },
  "kevin.oc@emeraldcloud.ie": { designation: "Cloud Solutions Architect", contactType: "Vendor" },
  "fatima.z@oasisformations.ae": { designation: "Head of Client Relations", contactType: "Customer" },
  "daniel.c@omnitechglobal.com": { designation: "VP of Global Sales", contactType: "Prospect" },
};

export const seedContact = async (
  globalAdminUser?: IAdmin | null,
  subAdminUser?: IAdmin | null
) => {
  console.log("🌱 Seeding 20 Contacts from Lead Schema into Database...");

  // 1. Fetch leads from database (up to 20)
  let leads = await Lead.find().limit(20);

  if (leads.length === 0) {
    console.log("⚠️ No leads found. Running seedLead first...");
    leads = (await seedLead(globalAdminUser, subAdminUser)) as any;
  }

  const existingContactCount = await Contact.countDocuments();
  if (existingContactCount >= 20) {
    console.log(`ℹ️ Database already contains ${existingContactCount} contacts. Seeding skipped.`);
    return await Contact.find().limit(20);
  }

  // 2. Prepare contact documents from each lead
  const contactsToInsert = leads.map((lead) => {
    const meta = lead.email ? DESIGNATIONS[lead.email] : undefined;
    const designation = meta?.designation || "Director / Senior Executive";
    let contactType: ContactType = meta?.contactType || "Prospect";

    // Dynamic contactType fallback based on lead status/stage if not in meta
    if (!meta) {
      if (lead.leadStage === "Closed Won" || lead.leadStatus === "Closed Deal") {
        contactType = "Customer";
      } else if (lead.leadSource === "Partner" || lead.leadSource === "External Referral") {
        contactType = "Partner";
      }
    }

    return {
      leadId: lead._id,
      firstName: lead.firstName,
      lastName: lead.lastName || "",
      email: lead.email || "",
      phoneNumber: lead.phoneNumber,
      company: lead.company || null,
      industry: lead.industry || null,
      designation,
      contactType,
      contactOwner: lead.leadOwner || globalAdminUser?._id,
      source: lead.leadSource || null,
      notes: lead.notes || "",
    };
  });

  // 3. Upsert / Insert contacts
  let insertedCount = 0;
  for (const contactData of contactsToInsert) {
    const res = await Contact.updateOne(
      { leadId: contactData.leadId } as any,
      { $setOnInsert: contactData } as any,
      { upsert: true }
    );
    if (res.upsertedCount > 0) {
      insertedCount += res.upsertedCount;
    }
  }

  const allContacts = await Contact.find().limit(20);
  console.log(`✅ Successfully seeded/ensured ${allContacts.length} contacts linked to leads in the database!`);
  return allContacts;
};

// Standalone execution support
const isDirectExecution =
  process.argv[1]?.includes("seedContact.js") ||
  process.argv[1]?.includes("seedContact.ts");

if (isDirectExecution) {
  (async () => {
    try {
      await connectDB();
      await seedContact();
    } catch (error) {
      console.error("❌ Failed to seed contacts:", error);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
      console.log("🔌 Database connection closed.");
      process.exit(process.exitCode || 0);
    }
  })();
}

export default seedContact;
