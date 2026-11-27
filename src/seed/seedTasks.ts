import mongoose from "mongoose";
import { Admin } from "../models/adminModel.js";
import { Lead } from "../models/leadModel.js";
import { Contact } from "../models/contactModel.js";
import { Deal } from "../models/dealModel.js";
import Task from "../models/taskModel.js";
import TaskActivity from "../models/taskActivityModel.js";
import TaskNotification from "../models/taskNotificationModel.js";

export const seedTasksData = async () => {
  console.log("🌱 Seeding Tasks & Follow-ups Data...");

  const globalAdmin = await Admin.findOne({ role: "super_admin" });
  const subAdmin = await Admin.findOne({ role: "sub_admin" });

  if (!globalAdmin) {
    console.log("⚠️ No Global Admin found. Please run seedAll first.");
    return;
  }

  const assignee = subAdmin || globalAdmin;

  const count = await Task.countDocuments();
  if (count > 0) {
    console.log(`ℹ️ Tasks already seeded (${count} tasks exist). Skipping.`);
    return;
  }

  const sampleLead = await Lead.findOne();
  const sampleContact = await Contact.findOne();
  const sampleDeal = await Deal.findOne();

  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const twoDaysAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000);
  const todayLater = new Date(now.getTime() + 4 * 60 * 60 * 1000);
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const inThreeDays = new Date(now.getTime() + 72 * 60 * 60 * 1000);

  const sampleTasks = [
    {
      title: "Urgent: Follow up on enterprise proposal feedback",
      taskType: "Follow-up",
      description: "Contact client to review proposal details and confirm next evaluation meeting.",
      priority: "High",
      status: "Pending",
      assignedTo: assignee._id,
      assignedBy: globalAdmin._id,
      dueAt: yesterday, // Overdue!
      relatedType: sampleLead ? "Lead" : "General",
      relatedId: sampleLead?._id || null,
      createdBy: globalAdmin._id,
    },
    {
      title: "Review CRM customization scope with client",
      taskType: "Call",
      description: "Discuss requirements for multi-currency handling and lead assignment workflows.",
      priority: "Medium",
      status: "Pending",
      assignedTo: assignee._id,
      assignedBy: globalAdmin._id,
      dueAt: todayLater, // Today!
      relatedType: sampleContact ? "Contact" : "General",
      relatedId: sampleContact?._id || null,
      createdBy: globalAdmin._id,
    },
    {
      title: "Executive product demo & SLA presentation",
      taskType: "Demo",
      description: "Demonstrate core CRM capabilities and answer IT security questions.",
      priority: "High",
      status: "In Progress",
      assignedTo: assignee._id,
      assignedBy: globalAdmin._id,
      dueAt: inThreeDays, // Upcoming!
      relatedType: sampleDeal ? "Deal" : "General",
      relatedId: sampleDeal?._id || null,
      createdBy: globalAdmin._id,
    },
    {
      title: "Send finalized corporate quotation",
      taskType: "Send Proposal",
      description: "Send official PDF quotation with payment terms to procurement.",
      priority: "Medium",
      status: "Completed",
      completionNotes: "Quotation sent via email to procurement officer; confirmed receipt.",
      completedAt: yesterday,
      assignedTo: assignee._id,
      assignedBy: globalAdmin._id,
      dueAt: twoDaysAgo,
      relatedType: "General",
      relatedId: null,
      createdBy: globalAdmin._id,
    },
    {
      title: "Onsite technical audit in Abu Dhabi branch",
      taskType: "Meeting",
      description: "Conduct physical assessment of server infrastructure.",
      priority: "Low",
      status: "Rejected",
      rejectionReason: "Client postponed the visit indefinitely due to office refurbishment.",
      rejectedAt: yesterday,
      assignedTo: assignee._id,
      assignedBy: globalAdmin._id,
      dueAt: tomorrow,
      relatedType: "General",
      relatedId: null,
      createdBy: globalAdmin._id,
    },
    {
      title: "Weekly sales pipeline analysis & hygiene review",
      taskType: "Other",
      description: "Review all open deals in Proposal and Follow-up stages to update forecast probabilities.",
      priority: "Medium",
      status: "Pending",
      assignedTo: assignee._id,
      assignedBy: globalAdmin._id,
      dueAt: tomorrow,
      relatedType: "General",
      relatedId: null,
      createdBy: globalAdmin._id,
    },
  ];

  for (const item of sampleTasks) {
    const task: any = await Task.create({
      ...item,
      assignmentVersion: 1,
    } as any);

    await TaskActivity.create({
      taskId: task._id,
      action: "CREATED",
      performedBy: globalAdmin._id,
      newValues: { title: task.title, status: task.status, assignedTo: task.assignedTo },
      notes: "Task created during initial seeding",
    });

    if (task.status === "Completed") {
      await TaskActivity.create({
        taskId: task._id,
        action: "COMPLETED",
        performedBy: assignee._id,
        newValues: { status: "Completed", completionNotes: task.completionNotes },
        notes: "Task marked completed during seeding",
      });
    } else if (task.status === "Rejected") {
      await TaskActivity.create({
        taskId: task._id,
        action: "REJECTED",
        performedBy: assignee._id,
        newValues: { status: "Rejected", rejectionReason: task.rejectionReason },
        notes: "Task rejected during seeding",
      });
    } else {
      // Pending or In Progress -> create unseen notification for popup testing!
      await TaskNotification.create({
        taskId: task._id,
        userId: assignee._id,
        assignmentVersion: 1,
        type: "ASSIGNED",
        isDismissed: false,
      });
    }
  }

  console.log(`✅ Seeded ${sampleTasks.length} sample tasks successfully.`);
};
