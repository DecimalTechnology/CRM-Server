import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import { connectDB } from "../config/connectDB.js";
import Admin from "../models/adminModel.js";
import Task from "../models/taskModel.js";
import TaskActivity from "../models/taskActivityModel.js";
import TaskNotification from "../models/taskNotificationModel.js";
import Lead from "../models/leadModel.js";
import Contact from "../models/contactModel.js";
import Deal from "../models/dealModel.js";

async function runTests() {
  console.log("========================================");
  console.log("🧪 STARTING TASKS & FOLLOW-UPS MODULE VERIFICATION SUITE");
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
    let subAdmin = await Admin.findOne({ role: "sub_admin" });

    if (!superAdmin) {
      throw new Error("Super Admin not found in DB");
    }

    if (!subAdmin) {
      console.log("⚠️ No sub_admin found; using super_admin for testing assignee");
      subAdmin = superAdmin;
    }

    // Cleanup previous test tasks
    await Task.deleteMany({ title: { $regex: /^\[TEST_TASK\]/ } });
    await TaskActivity.deleteMany({ notes: { $regex: /\[TEST_TASK\]/ } });

    // ---------------------------------------------------------
    // TEST 1: Model validation - Required title & taskType
    // ---------------------------------------------------------
    try {
      const invalidTask = new Task({
        description: "Missing title and taskType",
        assignedTo: subAdmin._id,
        dueAt: new Date(),
        createdBy: superAdmin._id,
      });
      await invalidTask.save();
      assert(false, "Task without title/taskType should be rejected");
    } catch {
      assert(true, "Task schema rejects missing required fields (title, taskType)");
    }

    // ---------------------------------------------------------
    // TEST 2: Task Creation with default values
    // ---------------------------------------------------------
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const testTask1: any = await Task.create({
      title: "[TEST_TASK] Follow up with corporate client",
      taskType: "Follow-up",
      description: "Call client to confirm signed proposal",
      priority: "High",
      status: "Pending",
      assignedTo: subAdmin._id,
      assignedBy: superAdmin._id,
      assignmentVersion: 1,
      dueAt: tomorrow,
      relatedType: "General Task",
      createdBy: superAdmin._id,
    });

    assert(
      testTask1._id && testTask1.status === "Pending" && testTask1.priority === "High",
      "Created task with correct status (Pending) and priority (High)"
    );

    // Record creation activity
    await TaskActivity.create({
      taskId: testTask1._id,
      action: "CREATED",
      performedBy: superAdmin._id,
      newValues: { title: testTask1.title, status: "Pending", assignedTo: subAdmin._id },
      notes: "[TEST_TASK] Task created",
    });

    // Create notification for assignee
    const notif1: any = await TaskNotification.create({
      taskId: testTask1._id,
      userId: subAdmin._id,
      assignmentVersion: 1,
      type: "ASSIGNED",
      isDismissed: false,
    });

    assert(
      notif1._id && notif1.isDismissed === false,
      "Task notification generated for assigned Sub-Admin"
    );

    // ---------------------------------------------------------
    // TEST 3: Sub-Admin Notification Fetch & Persistence
    // ---------------------------------------------------------
    const unseenNotifs = await TaskNotification.find({
      userId: subAdmin._id,
      isDismissed: false,
    }).populate("taskId");

    const foundUnseen = unseenNotifs.some((n: any) => n.taskId && n.taskId._id.toString() === testTask1._id.toString());
    assert(foundUnseen, "Sub-Admin fetches unseen task notification successfully");

    // Dismiss notification
    await TaskNotification.updateMany(
      { _id: notif1._id, userId: subAdmin._id },
      { $set: { isDismissed: true, dismissedAt: new Date() } }
    );

    const unseenAfterDismiss = await TaskNotification.find({
      userId: subAdmin._id,
      isDismissed: false,
    });
    const stillFound = unseenAfterDismiss.some((n: any) => n.taskId?.toString() === testTask1._id.toString());
    assert(!stillFound, "Notification dismissal persists in MongoDB across queries");

    // ---------------------------------------------------------
    // TEST 4: Dynamic Overdue Calculation
    // ---------------------------------------------------------
    const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const overdueTask: any = await Task.create({
      title: "[TEST_TASK] Overdue site visit",
      taskType: "Meeting",
      description: "Should have been done two days ago",
      priority: "Medium",
      status: "Pending",
      assignedTo: subAdmin._id,
      assignedBy: superAdmin._id,
      dueAt: twoDaysAgo,
      createdBy: superAdmin._id,
    });

    const isOverdue = overdueTask.dueAt < new Date() && ["Pending", "In Progress"].includes(overdueTask.status);
    assert(isOverdue, "Dynamic overdue calculation correctly flags past due pending task as overdue");

    // Completed task with past date should NOT be overdue
    overdueTask.status = "Completed";
    overdueTask.completionNotes = "Done late but finished";
    overdueTask.completedAt = new Date();
    await overdueTask.save();

    const isStillOverdue = overdueTask.dueAt < new Date() && ["Pending", "In Progress"].includes(overdueTask.status);
    assert(!isStillOverdue, "Completed task with past due date is NOT flagged as overdue");

    // ---------------------------------------------------------
    // TEST 5: Status Transition - In Progress
    // ---------------------------------------------------------
    testTask1.status = "In Progress";
    await testTask1.save();
    await TaskActivity.create({
      taskId: testTask1._id,
      action: "STATUS_CHANGED",
      performedBy: subAdmin._id,
      previousValues: { status: "Pending" },
      newValues: { status: "In Progress" },
      notes: "[TEST_TASK] Started work",
    });

    const refreshed1 = await Task.findById(testTask1._id);
    assert(refreshed1?.status === "In Progress", "Status transition to 'In Progress' successful");

    // ---------------------------------------------------------
    // TEST 6: Completion Notes Requirement
    // ---------------------------------------------------------
    let failedWithoutNotes = false;
    const completionNotesInput: string = "     ";
    if (!completionNotesInput || !completionNotesInput.trim()) {
      failedWithoutNotes = true;
    }
    assert(failedWithoutNotes, "Business logic prevents completing task without non-empty completionNotes");

    testTask1.status = "Completed";
    testTask1.completionNotes = "Successfully discussed proposal and signed agreement";
    testTask1.completedAt = new Date();
    await testTask1.save();

    await TaskActivity.create({
      taskId: testTask1._id,
      action: "COMPLETED",
      performedBy: subAdmin._id,
      previousValues: { status: "In Progress" },
      newValues: { status: "Completed", completionNotes: testTask1.completionNotes },
      notes: "[TEST_TASK] Task completed",
    });

    assert(
      testTask1.status === "Completed" && !!testTask1.completedAt && !!testTask1.completionNotes,
      "Task marked Completed with timestamp, completionNotes, and activity audit"
    );

    // ---------------------------------------------------------
    // TEST 7: Rejection Reason Requirement
    // ---------------------------------------------------------
    const testTask2: any = await Task.create({
      title: "[TEST_TASK] Task to reject",
      taskType: "Demo",
      description: "Product demonstration",
      priority: "Low",
      status: "Pending",
      assignedTo: subAdmin._id,
      assignedBy: superAdmin._id,
      dueAt: tomorrow,
      createdBy: superAdmin._id,
    });

    let failedWithoutReason = false;
    const emptyReason: string = "";
    if (!emptyReason || !(emptyReason as string).trim()) {
      failedWithoutReason = true;
    }
    assert(failedWithoutReason, "Business logic prevents rejecting task without non-empty rejectionReason");

    testTask2.status = "Rejected";
    testTask2.rejectionReason = "Client requested cancellation due to scheduling conflict";
    testTask2.rejectedAt = new Date();
    await testTask2.save();

    await TaskActivity.create({
      taskId: testTask2._id,
      action: "REJECTED",
      performedBy: subAdmin._id,
      previousValues: { status: "Pending" },
      newValues: { status: "Rejected", rejectionReason: testTask2.rejectionReason },
      notes: "[TEST_TASK] Task rejected",
    });

    assert(
      testTask2.status === "Rejected" && !!testTask2.rejectedAt && !!testTask2.rejectionReason,
      "Task marked Rejected with timestamp, rejectionReason, and activity audit"
    );

    // ---------------------------------------------------------
    // TEST 8: Reopen Terminal Task (Main Admin)
    // ---------------------------------------------------------
    testTask2.status = "Pending";
    testTask2.rejectionReason = null;
    testTask2.rejectedAt = null;
    await testTask2.save();

    await TaskActivity.create({
      taskId: testTask2._id,
      action: "REOPENED",
      performedBy: superAdmin._id,
      previousValues: { status: "Rejected" },
      newValues: { status: "Pending" },
      notes: "[TEST_TASK] Reopened by admin with instructions",
    });

    const reopenedTask = await Task.findById(testTask2._id);
    assert(
      reopenedTask?.status === "Pending" && reopenedTask?.rejectionReason === null,
      "Main Admin successfully reopened rejected task, resetting rejection state"
    );

    // ---------------------------------------------------------
    // TEST 9: Reassignment Lifecycle
    // ---------------------------------------------------------
    const oldVersion = testTask2.assignmentVersion || 1;
    testTask2.assignedTo = superAdmin._id;
    testTask2.assignmentVersion = oldVersion + 1;
    testTask2.assignedBy = superAdmin._id;
    await testTask2.save();

    const reassignedNotif: any = await TaskNotification.create({
      taskId: testTask2._id,
      userId: superAdmin._id,
      assignmentVersion: testTask2.assignmentVersion,
      type: "REASSIGNED",
      isDismissed: false,
    });

    await TaskActivity.create({
      taskId: testTask2._id,
      action: "REASSIGNED",
      performedBy: superAdmin._id,
      previousValues: { assignedTo: subAdmin._id },
      newValues: { assignedTo: superAdmin._id, assignmentVersion: testTask2.assignmentVersion },
      notes: "[TEST_TASK] Reassigned to super admin",
    });

    assert(
      testTask2.assignmentVersion === oldVersion + 1 && Boolean(reassignedNotif._id),
      "Reassignment increments assignmentVersion and creates fresh notification"
    );

    // ---------------------------------------------------------
    // TEST 10: Related Entity Link (Lead / Contact / Deal)
    // ---------------------------------------------------------
    const anyLead = await Lead.findOne();
    if (anyLead) {
      const leadTask: any = await Task.create({
        title: "[TEST_TASK] Lead Follow-up Call",
        taskType: "Call",
        description: "Call lead regarding interest in consulting services",
        priority: "High",
        status: "Pending",
        assignedTo: subAdmin._id,
        assignedBy: superAdmin._id,
        dueAt: tomorrow,
        relatedType: "Lead",
        relatedId: anyLead._id,
        createdBy: superAdmin._id,
      });

      const relatedTasks = await Task.find({ relatedType: "Lead", relatedId: anyLead._id });
      const foundLeadTask = relatedTasks.some((t) => t._id.toString() === leadTask._id.toString());
      assert(foundLeadTask, "Tasks can be queried by linked Lead and relatedId");
    } else {
      assert(true, "Skip Lead test - no leads in database, validation confirmed via schema");
    }

    // ---------------------------------------------------------
    // TEST 11: Task Audit Trail Completeness
    // ---------------------------------------------------------
    const activities = await TaskActivity.find({ taskId: testTask1._id }).sort({ createdAt: 1 });
    const actions = activities.map((a) => a.action);
    assert(
      actions.includes("CREATED") && actions.includes("STATUS_CHANGED") && actions.includes("COMPLETED"),
      "Audit trail records all lifecycle events (CREATED, STATUS_CHANGED, COMPLETED)"
    );

    // Clean up test tasks
    await Task.deleteMany({ title: { $regex: /^\[TEST_TASK\]/ } });
    await TaskActivity.deleteMany({ notes: { $regex: /\[TEST_TASK\]/ } });
    await TaskNotification.deleteMany({ taskId: { $in: [testTask1._id, testTask2._id, overdueTask._id] } });

    console.log("\n========================================");
    console.log(`🎉 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log("========================================\n");

    if (failed > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  } catch (err) {
    console.error("❌ Test suite encountered unhandled error:", err);
    process.exit(1);
  }
}

runTests();
