import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import { connectDB } from "../config/connectDB.js";
import Admin from "../models/adminModel.js";
import SalesTarget from "../models/salesTargetModel.js";
import Deal from "../models/dealModel.js";
import Lead from "../models/leadModel.js";
import Contact from "../models/contactModel.js";
import { STAGE_PROBABILITIES } from "../constants/salesConstants.js";
import { resolveReportingPeriod } from "../utils/salesCalculations.js";

async function runTests() {
  console.log("========================================");
  console.log("🧪 STARTING SALES TARGET & FORECAST VERIFICATION SUITE");
  console.log("========================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`❌ FAIL: ${testName}`);
      failed++;
    }
  }

  try {
    await connectDB();

    const superAdmin = await Admin.findOne({ role: "super_admin" });
    const subAdmin = await Admin.findOne({ role: "sub_admin" });

    if (!superAdmin) {
      throw new Error("Super Admin not found in DB");
    }

    const testMonthStart = new Date(Date.UTC(2027, 5, 1, 0, 0, 0, 0));
    const testMonthEnd = new Date(Date.UTC(2027, 5, 30, 23, 59, 59, 999));

    // Cleanup any prior test artifacts for June 2027
    await SalesTarget.deleteMany({ periodStart: testMonthStart });
    await Deal.deleteMany({ title: { $regex: /^\[TEST\]/ } });

    // TEST 1: Prevent negative targetAmount
    try {
      const negativeTarget = new SalesTarget({
        targetType: "Monthly",
        targetAmount: -5000,
        assignedTo: null,
        periodStart: testMonthStart,
        periodEnd: testMonthEnd,
        createdBy: superAdmin._id,
      });
      await negativeTarget.save();
      assert(false, "Negative target amount should be rejected");
    } catch {
      assert(true, "Negative target amount rejected as expected");
    }

    // TEST 2: Prevent periodEnd < periodStart
    try {
      const invalidPeriod = new SalesTarget({
        targetType: "Monthly",
        targetAmount: 50000,
        assignedTo: null,
        periodStart: testMonthEnd,
        periodEnd: testMonthStart,
        createdBy: superAdmin._id,
      });
      await invalidPeriod.save();
      assert(false, "Invalid period (end < start) should be rejected");
    } catch {
      assert(true, "Invalid period (end < start) rejected as expected");
    }

    // TEST 3: Create Company Target
    const companyTarget = await SalesTarget.create({
      targetType: "Monthly",
      targetAmount: 100000,
      assignedTo: null,
      periodStart: testMonthStart,
      periodEnd: testMonthEnd,
      createdBy: superAdmin._id,
      history: [
        {
          targetAmount: 100000,
          targetType: "Monthly",
          periodStart: testMonthStart,
          periodEnd: testMonthEnd,
          updatedBy: superAdmin._id,
          updatedAt: new Date(),
          note: "Test company target",
        },
      ],
    });
    assert(companyTarget && companyTarget.targetAmount === 100000, "Created company sales target");

    // TEST 4: Prevent duplicate target for same owner, type, and period
    try {
      await SalesTarget.create({
        targetType: "Monthly",
        targetAmount: 120000,
        assignedTo: null,
        periodStart: testMonthStart,
        periodEnd: testMonthEnd,
        createdBy: superAdmin._id,
      });
      assert(false, "Duplicate company sales target should be prevented");
    } catch {
      assert(true, "Duplicate company sales target prevented by compound unique index");
    }

    // TEST 5: Create Sub-Admin Target (overlapping period with company, non-interfering)
    if (subAdmin) {
      const subTarget = await SalesTarget.create({
        targetType: "Monthly",
        targetAmount: 40000,
        assignedTo: subAdmin._id,
        periodStart: testMonthStart,
        periodEnd: testMonthEnd,
        createdBy: superAdmin._id,
      });
      assert(subTarget && subTarget.targetAmount === 40000, "Created sub-admin specific sales target");

      // Verify audit history preservation
      subTarget.history.push({
        targetAmount: subTarget.targetAmount,
        targetType: subTarget.targetType,
        periodStart: subTarget.periodStart,
        periodEnd: subTarget.periodEnd,
        updatedBy: superAdmin._id,
        updatedAt: new Date(),
        note: "Audited update",
      });
      subTarget.targetAmount = 45000;
      await subTarget.save();

      const updated = await SalesTarget.findById(subTarget._id);
      assert(
        updated?.targetAmount === 45000 && updated.history.length === 1,
        "Sales target update preserves audit history"
      );
    }

    // TEST 6: Prevent negative dealValue
    try {
      const negativeDeal = new Deal({
        title: "[TEST] Negative Value Deal",
        owner: superAdmin._id,
        service: "Website Development",
        dealValue: -1000,
        stage: "Proposal",
        createdBy: superAdmin._id,
      });
      await negativeDeal.save();
      assert(false, "Negative deal value should be rejected");
    } catch {
      assert(true, "Negative deal value rejected as expected");
    }

    // TEST 7: Deal creation with automatic stage probability assignment
    const proposalDeal = await Deal.create({
      title: "[TEST] Proposal Website",
      owner: superAdmin._id,
      service: "Website Development",
      dealValue: 20000,
      stage: "Proposal",
      expectedCloseDate: new Date(Date.UTC(2027, 5, 15)),
      createdBy: superAdmin._id,
    });
    assert(
      proposalDeal.probability === STAGE_PROBABILITIES["Proposal"],
      `Proposal deal has correct default probability (${STAGE_PROBABILITIES["Proposal"]}%)`
    );

    // TEST 8: Moving deal to Won sets probability to 100% and sets actualClosedDate
    proposalDeal.stage = "Won";
    proposalDeal.actualClosedDate = new Date(Date.UTC(2027, 5, 12));
    await proposalDeal.save();
    const wonDeal = await Deal.findById(proposalDeal._id);
    assert(
      wonDeal?.probability === 100 && wonDeal.actualClosedDate !== null,
      "Moving deal to Won sets probability to 100% and records closing date"
    );

    // TEST 9: Moving deal to Lost sets probability to 0%
    const lostDeal = await Deal.create({
      title: "[TEST] Lost Inquiry",
      owner: superAdmin._id,
      service: "SEO",
      dealValue: 10000,
      stage: "Lost",
      expectedCloseDate: new Date(Date.UTC(2027, 5, 10)),
      createdBy: superAdmin._id,
    });
    assert(lostDeal.probability === 0 && lostDeal.actualClosedDate !== null, "Lost deal has 0% probability");

    // TEST 10: Multiple Deals against one Contact
    const testContact = await Contact.findOne();
    if (testContact) {
      const contactDeal1 = await Deal.create({
        title: "[TEST] Contact Deal 1",
        contactId: testContact._id,
        owner: superAdmin._id,
        service: "WhatsApp API",
        dealValue: 15000,
        stage: "Negotiation",
        expectedCloseDate: new Date(Date.UTC(2027, 5, 20)),
        createdBy: superAdmin._id,
      });
      const contactDeal2 = await Deal.create({
        title: "[TEST] Contact Deal 2",
        contactId: testContact._id,
        owner: superAdmin._id,
        service: "Mobile Application",
        dealValue: 25000,
        stage: "Follow-up",
        expectedCloseDate: new Date(Date.UTC(2027, 5, 25)),
        createdBy: superAdmin._id,
      });

      const linkedDeals = await Deal.find({ contactId: testContact._id, title: { $regex: /^\[TEST\]/ } });
      assert(linkedDeals.length === 2, "Multiple deals successfully linked to a single contact");
    }

    // TEST 11: Dynamic Forecast Calculations in period
    // In June 2027:
    // Won Deal: AED 20,000 (actualClosedDate: June 2027)
    // Lost Deal: AED 10,000 (probability 0%, excluded from open pipeline)
    // Contact Deal 1: AED 15,000 (stage Negotiation, 80% prob -> weighted = 12,000)
    // Contact Deal 2: AED 25,000 (stage Follow-up, 70% prob -> weighted = 17,500)
    // Total Open Pipeline = 15,000 + 25,000 = AED 40,000
    // Total Weighted Forecast = 12,000 + 17,500 = AED 29,500
    // Projected Total = 20,000 (won) + 29,500 (weighted) = AED 49,500
    // Target Amount = AED 100,000
    // Target Gap = 100,000 - 20,000 = AED 80,000
    // Achievement % = (20,000 / 100,000) * 100 = 20%
    // Forecast Coverage % = (49,500 / 100,000) * 100 = 49.5%

    const wonAgg = await Deal.aggregate([
      {
        $match: {
          title: { $regex: /^\[TEST\]/ },
          stage: "Won",
          actualClosedDate: { $gte: testMonthStart, $lte: testMonthEnd },
        },
      },
      { $group: { _id: null, total: { $sum: "$dealValue" } } },
    ]);
    const testWonRev = wonAgg[0]?.total || 0;
    assert(testWonRev === 20000, `Actual Won Revenue is correctly AED 20,000 (got ${testWonRev})`);

    const openAgg = await Deal.aggregate([
      {
        $match: {
          title: { $regex: /^\[TEST\]/ },
          stage: { $nin: ["Won", "Lost"] },
          expectedCloseDate: { $gte: testMonthStart, $lte: testMonthEnd },
        },
      },
      {
        $group: {
          _id: null,
          openPipeline: { $sum: "$dealValue" },
          weighted: {
            $sum: {
              $multiply: ["$dealValue", { $divide: ["$probability", 100] }],
            },
          },
        },
      },
    ]);

    const testOpenPipeline = openAgg[0]?.openPipeline || 0;
    const testWeighted = Math.round(openAgg[0]?.weighted || 0);

    assert(testOpenPipeline === 40000, `Open Pipeline Value is correctly AED 40,000 (got ${testOpenPipeline})`);
    assert(testWeighted === 29500, `Weighted Pipeline Forecast is correctly AED 29,500 (got ${testWeighted})`);

    const testProjected = testWonRev + testWeighted;
    assert(testProjected === 49500, `Projected Total Sales is correctly AED 49,500 (got ${testProjected})`);

    const targetGap = Math.max(0, 100000 - testWonRev);
    assert(targetGap === 80000, `Target Gap is correctly AED 80,000 (got ${targetGap})`);

    const achievement = (testWonRev / 100000) * 100;
    assert(achievement === 20, `Target Achievement is correctly 20% (got ${achievement}%)`);

    const coverage = (testProjected / 100000) * 100;
    assert(coverage === 49.5, `Forecast Coverage is correctly 49.5% (got ${coverage}%)`);

    // TEST 12: Updating expectedCloseDate moves forecast out of period
    const cDeal1 = await Deal.findOne({ title: "[TEST] Contact Deal 1" });
    if (cDeal1) {
      cDeal1.expectedCloseDate = new Date(Date.UTC(2027, 6, 15)); // Move to July 2027
      await cDeal1.save();

      const recomputedOpenAgg = await Deal.aggregate([
        {
          $match: {
            title: { $regex: /^\[TEST\]/ },
            stage: { $nin: ["Won", "Lost"] },
            expectedCloseDate: { $gte: testMonthStart, $lte: testMonthEnd },
          },
        },
        {
          $group: {
            _id: null,
            openPipeline: { $sum: "$dealValue" },
            weighted: {
              $sum: {
                $multiply: ["$dealValue", { $divide: ["$probability", 100] }],
              },
            },
          },
        },
      ]);
      const newOpen = recomputedOpenAgg[0]?.openPipeline || 0;
      assert(
        newOpen === 25000,
        `Moving expectedCloseDate outside period updates open pipeline attribution (new total: AED ${newOpen})`
      );
    }

    // Cleanup test data
    await SalesTarget.deleteMany({ periodStart: testMonthStart });
    await Deal.deleteMany({ title: { $regex: /^\[TEST\]/ } });
    console.log("🧹 Test cleanup completed.");
  } catch (err) {
    console.error("Test execution failed:", err);
    failed++;
  } finally {
    await mongoose.disconnect();
    console.log("\n========================================");
    console.log(`📊 TEST SUITE SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log("========================================\n");
    if (failed > 0) process.exitCode = 1;
  }
}

runTests();
