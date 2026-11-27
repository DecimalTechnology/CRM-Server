import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import Lead from "../../models/leadModel.js";
import Deal from "../../models/dealModel.js";
import Task from "../../models/taskModel.js";
import SalesTarget from "../../models/salesTargetModel.js";
import Admin from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { resolveReportingPeriod } from "../../utils/salesCalculations.js";
import { DEAL_STAGES, STAGE_PROBABILITIES, DEFAULT_CURRENCY } from "../../constants/salesConstants.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";

// Service cost ratios (estimated delivery cost as % of revenue)
const SERVICE_COST_RATIOS: Record<string, number> = {
  "Website Development": 0.35,
  SEO: 0.25,
  "WhatsApp API": 0.45,
  "Mobile Application": 0.40,
  "Cloud & DevOps": 0.35,
  "Digital Marketing": 0.30,
  "CRM Implementation": 0.30,
  "Other Services": 0.35,
};

export const getDashboardSummary = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const isSuperAdmin = req.admin?.role === "super_admin";
    const currentUserId = req.admin?._id;

    // Period boundaries (default current UTC month)
    const period = resolveReportingPeriod(req.query);
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    // Filter scope
    const dealQuery: any = {};
    const taskQuery: any = {};
    const leadQuery: any = {};

    if (!isSuperAdmin) {
      dealQuery.owner = currentUserId;
      taskQuery.assignedTo = currentUserId;
      leadQuery.$or = [
        { leadOwner: req.admin?.name },
        { leadOwner: req.admin?.email },
        { leadOwner: currentUserId?.toString() },
      ];
    }

    // 1. Fetch Deals
    const allDeals = await Deal.find(dealQuery)
      .populate("owner", "name email role")
      .populate("leadId", "name company email phoneNumber")
      .populate("contactId", "name company email phone")
      .sort({ createdAt: -1 });

    // Open deals vs Won deals
    const openDeals = allDeals.filter((d) => d.stage !== "Won" && d.stage !== "Lost");
    const wonDealsInPeriod = allDeals.filter((d) => {
      if (d.stage !== "Won") return false;
      const closedAt = d.actualClosedDate || d.updatedAt;
      return closedAt >= period.startDate && closedAt <= period.endDate;
    });

    const allWonDeals = allDeals.filter((d) => d.stage === "Won");

    const openPipelineValue = openDeals.reduce((sum, d) => sum + (d.dealValue || 0), 0);
    const weightedPipelineForecast = Math.round(
      openDeals.reduce((sum, d) => {
        const prob = d.probability ?? STAGE_PROBABILITIES[d.stage] ?? 0;
        return sum + (d.dealValue * prob) / 100;
      }, 0)
    );

    const wonRevenue = wonDealsInPeriod.reduce((sum, d) => sum + (d.dealValue || 0), 0);
    const totalWonRevenue = allWonDeals.reduce((sum, d) => sum + (d.dealValue || 0), 0);

    // Calculate Estimated Costs and Net Profit
    const estimatedWonCosts = wonDealsInPeriod.reduce((sum, d) => {
      const ratio = SERVICE_COST_RATIOS[d.service] || 0.35;
      return sum + d.dealValue * ratio;
    }, 0);

    const wonNetProfit = wonRevenue - estimatedWonCosts;
    const profitMarginPercent = wonRevenue > 0 ? Math.round((wonNetProfit / wonRevenue) * 100) : 65;

    // Projected Profit from open pipeline
    const projectedPipelineProfit = Math.round(weightedPipelineForecast * (profitMarginPercent / 100));

    // 2. Fetch Sales Targets for Period
    let targetAmount = 0;
    let targetAchievement = 0;
    let targetGap = 0;

    const targetQuery: any = {
      targetType: period.targetType,
      periodStart: { $lte: period.endDate },
      periodEnd: { $gte: period.startDate },
    };

    if (isSuperAdmin) {
      targetQuery.assignedTo = null; // Company-wide
    } else {
      targetQuery.assignedTo = currentUserId;
    }

    const targetDoc = await SalesTarget.findOne(targetQuery);
    if (targetDoc && targetDoc.targetAmount > 0) {
      targetAmount = targetDoc.targetAmount;
      targetAchievement = Math.round((wonRevenue / targetAmount) * 100);
      targetGap = Math.max(0, targetAmount - wonRevenue);
    }

    // 3. Fetch Tasks Metrics
    const allTasks = await Task.find(taskQuery)
      .populate("assignedTo", "name email role")
      .populate("assignedBy", "name email")
      .sort({ dueAt: 1 });

    const totalTasks = allTasks.length;
    const pendingTasks = allTasks.filter((t) => t.status === "Pending").length;
    const inProgressTasks = allTasks.filter((t) => t.status === "In Progress").length;
    const completedTasks = allTasks.filter((t) => t.status === "Completed").length;
    const rejectedTasks = allTasks.filter((t) => t.status === "Rejected").length;

    // Overdue tasks: past due and pending/in progress
    const overdueTasks = allTasks.filter(
      (t) => t.dueAt < now && ["Pending", "In Progress"].includes(t.status)
    ).length;

    // Due today tasks
    const todayTasks = allTasks.filter(
      (t) =>
        t.dueAt >= todayStart &&
        t.dueAt <= todayEnd &&
        ["Pending", "In Progress"].includes(t.status)
    ).length;

    // Urgent Tasks List (top 5 overdue or due today)
    const urgentTasks = allTasks
      .filter((t) => ["Pending", "In Progress"].includes(t.status))
      .slice(0, 5)
      .map((t) => ({
        id: t._id,
        title: t.title,
        taskType: t.taskType,
        priority: t.priority,
        status: t.status,
        dueAt: t.dueAt,
        isOverdue: t.dueAt < now,
        assignedTo: (t.assignedTo as any)?.name || "Unassigned",
        relatedType: t.relatedType,
      }));

    // 4. Fetch Leads Metrics
    const totalLeads = await Lead.countDocuments(leadQuery);
    const qualifiedLeads = await Lead.countDocuments({
      ...leadQuery,
      $or: [{ leadStatus: "Qualified" }, { stage: "Qualification" }, { leadStage: "Qualification" }],
    });

    const recentLeads = await Lead.find(leadQuery)
      .sort({ createdAt: -1 })
      .limit(5)
      .select("name company email phoneNumber leadStatus leadStage stage leadOwner createdAt");

    // 5. Stage Breakdown
    const pipelineByStage = DEAL_STAGES.map((stage) => {
      const stageDeals = allDeals.filter((d) => d.stage === stage);
      const stageTotalValue = stageDeals.reduce((sum, d) => sum + (d.dealValue || 0), 0);
      const prob = STAGE_PROBABILITIES[stage] || 0;
      const stageWeightedValue = Math.round((stageTotalValue * prob) / 100);

      return {
        stage,
        probability: prob,
        count: stageDeals.length,
        totalValue: stageTotalValue,
        weightedValue: stageWeightedValue,
      };
    });

    // 6. Service Profitability & Revenue Breakdown
    const serviceMap = new Map<string, { count: number; wonRevenue: number; openPipeline: number }>();
    allDeals.forEach((d) => {
      const srv = d.service || "Other Services";
      const existing = serviceMap.get(srv) || { count: 0, wonRevenue: 0, openPipeline: 0 };
      existing.count += 1;
      if (d.stage === "Won") {
        existing.wonRevenue += d.dealValue || 0;
      } else if (d.stage !== "Lost") {
        existing.openPipeline += d.dealValue || 0;
      }
      serviceMap.set(srv, existing);
    });

    const serviceBreakdown = Array.from(serviceMap.entries()).map(([service, val]) => {
      const costRatio = SERVICE_COST_RATIOS[service] || 0.35;
      const estCost = Math.round(val.wonRevenue * costRatio);
      const grossProfit = val.wonRevenue - estCost;
      const margin = val.wonRevenue > 0 ? Math.round((grossProfit / val.wonRevenue) * 100) : 65;

      return {
        service,
        dealCount: val.count,
        wonRevenue: val.wonRevenue,
        openPipeline: val.openPipeline,
        estimatedCost: estCost,
        grossProfit,
        profitMarginPercent: margin,
      };
    }).sort((a, b) => b.wonRevenue - a.wonRevenue);

    // 7. Sales Team Leaderboard (for Super Admin)
    let teamLeaderboard: any[] = [];
    if (isSuperAdmin) {
      const allAdmins = await Admin.find().select("name email role");
      teamLeaderboard = await Promise.all(
        allAdmins.map(async (adm) => {
          const admWonDeals = allDeals.filter(
            (d) => String((d.owner as any)?._id || d.owner) === String(adm._id) && d.stage === "Won"
          );
          const admWonRevenue = admWonDeals.reduce((sum, d) => sum + (d.dealValue || 0), 0);
          const admCompletedTasks = allTasks.filter(
            (t) => String((t.assignedTo as any)?._id || t.assignedTo) === String(adm._id) && t.status === "Completed"
          ).length;
          const admPendingTasks = allTasks.filter(
            (t) =>
              String((t.assignedTo as any)?._id || t.assignedTo) === String(adm._id) &&
              ["Pending", "In Progress"].includes(t.status)
          ).length;

          return {
            id: adm._id,
            name: adm.name,
            email: adm.email,
            role: adm.role,
            wonDealsCount: admWonDeals.length,
            wonRevenue: admWonRevenue,
            completedTasks: admCompletedTasks,
            pendingTasks: admPendingTasks,
          };
        })
      );

      teamLeaderboard.sort((a, b) => b.wonRevenue - a.wonRevenue);
    }

    res.status(STATUS_CODES.OK).json({
      success: true,
      period: {
        startDate: period.startDate,
        endDate: period.endDate,
        label: period.label,
        targetType: period.targetType,
        year: period.year,
        month: period.month,
        quarter: period.quarter,
      },
      scope: {
        isCompanyView: isSuperAdmin,
        currency: DEFAULT_CURRENCY,
      },
      metrics: {
        // Revenue & Profit
        wonRevenue,
        totalWonRevenue,
        estimatedCosts: estimatedWonCosts,
        netProfit: wonNetProfit,
        profitMarginPercent,
        projectedPipelineProfit,

        // Pipeline
        openPipelineValue,
        openDealsCount: openDeals.length,
        weightedPipelineForecast,
        totalDealsCount: allDeals.length,

        // Targets
        targetAmount,
        hasTargetSet: targetAmount > 0,
        targetAchievement,
        targetGap,

        // Leads
        totalLeads,
        qualifiedLeads,

        // Tasks
        totalTasks,
        pendingTasks,
        inProgressTasks,
        completedTasks,
        rejectedTasks,
        overdueTasks,
        todayTasks,
      },
      urgentTasks,
      recentLeads,
      pipelineByStage,
      serviceBreakdown,
      teamLeaderboard,
    });
  } catch (error) {
    next(error);
  }
};

