import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import Deal from "../../models/dealModel.js";
import SalesTarget from "../../models/salesTargetModel.js";
import Admin from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";
import {
  DEAL_STAGES,
  STAGE_PROBABILITIES,
  DEFAULT_CURRENCY,
  type DealStage,
} from "../../constants/salesConstants.js";
import { resolveReportingPeriod } from "../../utils/salesCalculations.js";
import { formatDealForClient } from "../deal/dealController.js";

/**
 * Resolves filter owner for request.
 * Sub-admins can only see their own metrics unless global admin.
 */
function resolveOwnerScope(req: AuthenticatedRequest, requestedOwner?: string) {
  if (req.admin?.role !== "super_admin") {
    return {
      isCompanyView: false,
      ownerId: req.admin?._id as mongoose.Types.ObjectId,
    };
  }

  if (!requestedOwner || requestedOwner === "all" || requestedOwner === "company") {
    return {
      isCompanyView: true,
      ownerId: null,
    };
  }

  if (mongoose.Types.ObjectId.isValid(requestedOwner)) {
    return {
      isCompanyView: false,
      ownerId: new mongoose.Types.ObjectId(requestedOwner),
    };
  }

  return {
    isCompanyView: true,
    ownerId: null,
  };
}

/**
 * @desc    Get Sales Forecast Overview (KPI Cards, progress, stage breakdown)
 * @route   GET /api/v1/admin/sales-forecast/overview
 */
export const getSalesForecastOverview = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const period = resolveReportingPeriod(req.query);
    const { isCompanyView, ownerId } = resolveOwnerScope(
      req,
      req.query.owner as string
    );

    // 1. Fetch Sales Target for this period & scope
    let targetDoc = null;
    if (isCompanyView) {
      // Company-wide target (assignedTo: null)
      targetDoc = await SalesTarget.findOne({
        assignedTo: null,
        targetType: period.targetType,
        periodStart: { $lte: period.endDate },
        periodEnd: { $gte: period.startDate },
      }).sort({ periodStart: -1 });
    } else if (ownerId) {
      // Individual salesperson target
      targetDoc = await SalesTarget.findOne({
        assignedTo: ownerId,
        targetType: period.targetType,
        periodStart: { $lte: period.endDate },
        periodEnd: { $gte: period.startDate },
      }).sort({ periodStart: -1 });
    }

    const targetAmount = targetDoc ? targetDoc.targetAmount : 0;

    // 2. Build base query for Deals
    const dealOwnerFilter: Record<string, any> = {};
    if (!isCompanyView && ownerId) {
      dealOwnerFilter.owner = ownerId;
    } else if (req.admin?.role !== "super_admin") {
      dealOwnerFilter.owner = req.admin?._id;
    }

    // 3. Actual Won Revenue: stage = "Won", closed within reporting period
    const wonDealsQuery = {
      ...dealOwnerFilter,
      stage: "Won",
      $or: [
        {
          actualClosedDate: {
            $gte: period.startDate,
            $lte: period.endDate,
          },
        },
        {
          actualClosedDate: null,
          updatedAt: {
            $gte: period.startDate,
            $lte: period.endDate,
          },
        },
      ],
    };

    const wonAggregation = await Deal.aggregate([
      { $match: wonDealsQuery },
      {
        $group: {
          _id: null,
          totalWon: { $sum: "$dealValue" },
          count: { $sum: 1 },
        },
      },
    ]);

    const actualWonRevenue = wonAggregation[0]?.totalWon || 0;
    const wonDealsCount = wonAggregation[0]?.count || 0;

    // 4. Open Pipeline Deals: expected to close in this period, not Won or Lost
    const openDealsQuery = {
      ...dealOwnerFilter,
      stage: { $nin: ["Won", "Lost"] },
      $or: [
        {
          expectedCloseDate: {
            $gte: period.startDate,
            $lte: period.endDate,
          },
        },
        // If expectedCloseDate is not explicitly set, include open deals created in or prior to period
        {
          expectedCloseDate: null,
          createdAt: { $lte: period.endDate },
        },
      ],
    };

    const openAggregation = await Deal.aggregate([
      { $match: openDealsQuery },
      {
        $group: {
          _id: null,
          openPipelineValue: { $sum: "$dealValue" },
          weightedForecast: {
            $sum: {
              $multiply: [
                "$dealValue",
                { $divide: [{ $ifNull: ["$probability", 10] }, 100] },
              ],
            },
          },
          count: { $sum: 1 },
        },
      },
    ]);

    const openPipelineValue = openAggregation[0]?.openPipelineValue || 0;
    const weightedPipelineForecast = Math.round(
      openAggregation[0]?.weightedForecast || 0
    );
    const openDealsCount = openAggregation[0]?.count || 0;

    // 5. Lost Deals in period (for reporting)
    const lostDealsQuery = {
      ...dealOwnerFilter,
      stage: "Lost",
      $or: [
        {
          actualClosedDate: {
            $gte: period.startDate,
            $lte: period.endDate,
          },
        },
        {
          actualClosedDate: null,
          updatedAt: {
            $gte: period.startDate,
            $lte: period.endDate,
          },
        },
      ],
    };

    const lostAggregation = await Deal.aggregate([
      { $match: lostDealsQuery },
      {
        $group: {
          _id: null,
          totalLost: { $sum: "$dealValue" },
          count: { $sum: 1 },
        },
      },
    ]);

    const lostValue = lostAggregation[0]?.totalLost || 0;
    const lostDealsCount = lostAggregation[0]?.count || 0;

    // 6. Calculated Metrics
    const projectedTotalSales = actualWonRevenue + weightedPipelineForecast;
    const targetGap = Math.max(0, targetAmount - actualWonRevenue);
    const overachievement = Math.max(0, actualWonRevenue - targetAmount);

    const forecastCoverage =
      targetAmount > 0
        ? Math.round((projectedTotalSales / targetAmount) * 1000) / 10
        : 0;

    const targetAchievement =
      targetAmount > 0
        ? Math.round((actualWonRevenue / targetAmount) * 1000) / 10
        : 0;

    const forecastToTargetGap = targetAmount - projectedTotalSales;

    // 7. Pipeline by Stage Breakdown
    const stageAggregation = await Deal.aggregate([
      {
        $match: {
          ...dealOwnerFilter,
          $or: [
            {
              stage: { $in: ["Won", "Lost"] },
              $or: [
                { actualClosedDate: { $gte: period.startDate, $lte: period.endDate } },
                { actualClosedDate: null, updatedAt: { $gte: period.startDate, $lte: period.endDate } },
              ],
            },
            {
              stage: { $nin: ["Won", "Lost"] },
              $or: [
                { expectedCloseDate: { $gte: period.startDate, $lte: period.endDate } },
                { expectedCloseDate: null, createdAt: { $lte: period.endDate } },
              ],
            },
          ],
        },
      },
      {
        $group: {
          _id: "$stage",
          count: { $sum: 1 },
          totalValue: { $sum: "$dealValue" },
          weightedValue: {
            $sum: {
              $multiply: [
                "$dealValue",
                { $divide: [{ $ifNull: ["$probability", 0] }, 100] },
              ],
            },
          },
        },
      },
    ]);

    const stageMap = new Map<string, { count: number; totalValue: number; weightedValue: number }>();
    stageAggregation.forEach((s) => {
      stageMap.set(s._id, {
        count: s.count,
        totalValue: s.totalValue,
        weightedValue: Math.round(s.weightedValue),
      });
    });

    const pipelineByStage = DEAL_STAGES.map((stg) => {
      const data = stageMap.get(stg) || { count: 0, totalValue: 0, weightedValue: 0 };
      return {
        stage: stg,
        probability: STAGE_PROBABILITIES[stg],
        count: data.count,
        totalValue: data.totalValue,
        weightedValue: data.weightedValue,
      };
    });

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
        isCompanyView,
        ownerId,
        currency: DEFAULT_CURRENCY,
      },
      metrics: {
        salesTarget: targetAmount,
        hasTargetSet: !!targetDoc,
        targetDocId: targetDoc?._id || null,
        actualWonRevenue,
        openPipelineValue,
        weightedPipelineForecast,
        projectedTotalSales,
        targetGap,
        overachievement,
        forecastCoverage,
        targetAchievement,
        forecastToTargetGap,
        wonDealsCount,
        openDealsCount,
        lostDealsCount,
        totalDealsCount: wonDealsCount + openDealsCount + lostDealsCount,
      },
      pipelineByStage,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get Performance breakdown by Salesperson
 * @route   GET /api/v1/admin/sales-forecast/by-owner
 */
export const getSalesForecastByOwner = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const period = resolveReportingPeriod(req.query);

    // List of admins to query
    let adminsQuery: Record<string, any> = { status: "active" };
    if (req.admin?.role !== "super_admin") {
      adminsQuery = { _id: req.admin?._id };
    }

    const admins = await Admin.find(adminsQuery).select("_id name email role");

    const performanceList = await Promise.all(
      admins.map(async (admin) => {
        // Individual target
        const targetDoc = await SalesTarget.findOne({
          assignedTo: admin._id,
          targetType: period.targetType,
          periodStart: { $lte: period.endDate },
          periodEnd: { $gte: period.startDate },
        }).sort({ periodStart: -1 });

        const targetAmount = targetDoc ? targetDoc.targetAmount : 0;

        // Won revenue
        const wonAgg = await Deal.aggregate([
          {
            $match: {
              owner: admin._id,
              stage: "Won",
              $or: [
                { actualClosedDate: { $gte: period.startDate, $lte: period.endDate } },
                { actualClosedDate: null, updatedAt: { $gte: period.startDate, $lte: period.endDate } },
              ],
            },
          },
          {
            $group: {
              _id: null,
              totalWon: { $sum: "$dealValue" },
              count: { $sum: 1 },
            },
          },
        ]);

        const wonRevenue = wonAgg[0]?.totalWon || 0;
        const wonCount = wonAgg[0]?.count || 0;

        // Open pipeline
        const openAgg = await Deal.aggregate([
          {
            $match: {
              owner: admin._id,
              stage: { $nin: ["Won", "Lost"] },
              $or: [
                { expectedCloseDate: { $gte: period.startDate, $lte: period.endDate } },
                { expectedCloseDate: null, createdAt: { $lte: period.endDate } },
              ],
            },
          },
          {
            $group: {
              _id: null,
              totalPipeline: { $sum: "$dealValue" },
              weightedForecast: {
                $sum: {
                  $multiply: [
                    "$dealValue",
                    { $divide: [{ $ifNull: ["$probability", 10] }, 100] },
                  ],
                },
              },
              count: { $sum: 1 },
            },
          },
        ]);

        const openPipelineValue = openAgg[0]?.totalPipeline || 0;
        const weightedForecast = Math.round(openAgg[0]?.weightedForecast || 0);
        const openCount = openAgg[0]?.count || 0;

        const projectedTotal = wonRevenue + weightedForecast;
        const achievement =
          targetAmount > 0
            ? Math.round((wonRevenue / targetAmount) * 1000) / 10
            : 0;

        const targetGap = Math.max(0, targetAmount - wonRevenue);
        const overachievement = Math.max(0, wonRevenue - targetAmount);

        return {
          adminId: admin._id,
          name: admin.name,
          email: admin.email,
          role: admin.role,
          target: targetAmount,
          wonRevenue,
          wonCount,
          forecast: weightedForecast,
          openPipelineValue,
          openCount,
          projectedTotal,
          achievement,
          targetGap,
          overachievement,
          currency: DEFAULT_CURRENCY,
        };
      })
    );

    res.status(STATUS_CODES.OK).json({
      success: true,
      period: {
        startDate: period.startDate,
        endDate: period.endDate,
        label: period.label,
        targetType: period.targetType,
      },
      salespeople: performanceList,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get Sales Forecast by Service
 * @route   GET /api/v1/admin/sales-forecast/by-service
 */
export const getSalesForecastByService = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const period = resolveReportingPeriod(req.query);
    const { isCompanyView, ownerId } = resolveOwnerScope(
      req,
      req.query.owner as string
    );

    const dealOwnerFilter: Record<string, any> = {};
    if (!isCompanyView && ownerId) {
      dealOwnerFilter.owner = ownerId;
    } else if (req.admin?.role !== "super_admin") {
      dealOwnerFilter.owner = req.admin?._id;
    }

    // Aggregate by service
    const serviceAggregation = await Deal.aggregate([
      {
        $match: {
          ...dealOwnerFilter,
          $or: [
            {
              stage: "Won",
              $or: [
                { actualClosedDate: { $gte: period.startDate, $lte: period.endDate } },
                { actualClosedDate: null, updatedAt: { $gte: period.startDate, $lte: period.endDate } },
              ],
            },
            {
              stage: { $nin: ["Won", "Lost"] },
              $or: [
                { expectedCloseDate: { $gte: period.startDate, $lte: period.endDate } },
                { expectedCloseDate: null, createdAt: { $lte: period.endDate } },
              ],
            },
          ],
        },
      },
      {
        $group: {
          _id: "$service",
          openDealsCount: {
            $sum: { $cond: [{ $in: ["$stage", ["Won", "Lost"]] }, 0, 1] },
          },
          openPipelineValue: {
            $sum: {
              $cond: [{ $in: ["$stage", ["Won", "Lost"]] }, 0, "$dealValue"],
            },
          },
          weightedForecast: {
            $sum: {
              $cond: [
                { $in: ["$stage", ["Won", "Lost"]] },
                0,
                {
                  $multiply: [
                    "$dealValue",
                    { $divide: [{ $ifNull: ["$probability", 10] }, 100] },
                  ],
                },
              ],
            },
          },
          wonRevenue: {
            $sum: {
              $cond: [{ $eq: ["$stage", "Won"] }, "$dealValue", 0],
            },
          },
          wonDealsCount: {
            $sum: {
              $cond: [{ $eq: ["$stage", "Won"] }, 1, 0],
            },
          },
          totalDealsCount: { $sum: 1 },
        },
      },
      { $sort: { openPipelineValue: -1, wonRevenue: -1 } },
    ]);

    const services = serviceAggregation.map((s) => ({
      service: s._id || "Unspecified Service",
      openDealsCount: s.openDealsCount,
      openPipelineValue: s.openPipelineValue,
      weightedForecast: Math.round(s.weightedForecast),
      wonRevenue: s.wonRevenue,
      wonDealsCount: s.wonDealsCount,
      totalDealsCount: s.totalDealsCount,
      currency: DEFAULT_CURRENCY,
    }));

    res.status(STATUS_CODES.OK).json({
      success: true,
      period: {
        startDate: period.startDate,
        endDate: period.endDate,
        label: period.label,
        targetType: period.targetType,
      },
      services,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get Pipeline Deals grouped by stage for Kanban board
 * @route   GET /api/v1/admin/sales-forecast/pipeline
 */
export const getSalesPipeline = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const period = resolveReportingPeriod(req.query);
    const { isCompanyView, ownerId } = resolveOwnerScope(
      req,
      req.query.owner as string
    );

    const query: Record<string, any> = {};
    if (!isCompanyView && ownerId) {
      query.owner = ownerId;
    } else if (req.admin?.role !== "super_admin") {
      query.owner = req.admin?._id;
    }

    if (req.query.service && req.query.service !== "all") {
      query.service = req.query.service;
    }

    const deals = await Deal.find(query)
      .populate("owner", "name email role")
      .populate("leadId", "firstName lastName company email phoneNumber")
      .populate("contactId", "firstName lastName company email phoneNumber")
      .sort({ createdAt: -1 });

    const formattedDeals = deals.map(formatDealForClient);

    // Group deals by stage
    const columns: Record<string, any[]> = {};
    DEAL_STAGES.forEach((stage) => {
      columns[stage] = [];
    });

    formattedDeals.forEach((deal) => {
      const col = columns[deal.stage] || columns["Lead / Inquiry"];
      if (col) {
        col.push(deal);
      }
    });

    const stageSummaries = DEAL_STAGES.map((stage) => {
      const stageDeals = columns[stage] || [];
      const totalValue = stageDeals.reduce((sum, d) => sum + (d.dealValue || 0), 0);
      const weightedValue = stageDeals.reduce((sum, d) => sum + (d.weightedValue || 0), 0);

      return {
        stage,
        probability: STAGE_PROBABILITIES[stage],
        count: stageDeals.length,
        totalValue,
        weightedValue,
        deals: stageDeals,
      };
    });

    res.status(STATUS_CODES.OK).json({
      success: true,
      period: {
        startDate: period.startDate,
        endDate: period.endDate,
        label: period.label,
        targetType: period.targetType,
      },
      columns: stageSummaries,
      totalDeals: deals.length,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get Historical Performance & Forecast comparison
 * @route   GET /api/v1/admin/sales-forecast/history
 */
export const getSalesForecastHistory = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { isCompanyView, ownerId } = resolveOwnerScope(
      req,
      req.query.owner as string
    );

    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth(); // 0-indexed

    // Generate past 6 months periods
    const periodsToQuery = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(currentYear, currentMonth - i, 1));
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth();
      const startDate = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0));
      const endDate = new Date(Date.UTC(y, m + 1, 0, 23, 59, 59, 999));
      const monthNames = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun",
        "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
      ];
      periodsToQuery.push({
        label: `${monthNames[m]} ${y}`,
        startDate,
        endDate,
      });
    }

    const historyData = await Promise.all(
      periodsToQuery.map(async (p) => {
        // Target
        let targetDoc = null;
        if (isCompanyView) {
          targetDoc = await SalesTarget.findOne({
            assignedTo: null,
            targetType: "Monthly",
            periodStart: { $lte: p.endDate },
            periodEnd: { $gte: p.startDate },
          }).sort({ periodStart: -1 });
        } else if (ownerId) {
          targetDoc = await SalesTarget.findOne({
            assignedTo: ownerId,
            targetType: "Monthly",
            periodStart: { $lte: p.endDate },
            periodEnd: { $gte: p.startDate },
          }).sort({ periodStart: -1 });
        }
        const targetAmount = targetDoc ? targetDoc.targetAmount : 0;

        // Won Revenue
        const matchQuery: Record<string, any> = {
          stage: "Won",
          $or: [
            { actualClosedDate: { $gte: p.startDate, $lte: p.endDate } },
            { actualClosedDate: null, updatedAt: { $gte: p.startDate, $lte: p.endDate } },
          ],
        };
        if (!isCompanyView && ownerId) {
          matchQuery.owner = ownerId;
        } else if (req.admin?.role !== "super_admin") {
          matchQuery.owner = req.admin?._id;
        }

        const wonAgg = await Deal.aggregate([
          { $match: matchQuery },
          { $group: { _id: null, total: { $sum: "$dealValue" }, count: { $sum: 1 } } },
        ]);

        const actualWon = wonAgg[0]?.total || 0;
        const wonCount = wonAgg[0]?.count || 0;

        const achievement =
          targetAmount > 0 ? Math.round((actualWon / targetAmount) * 1000) / 10 : 0;

        return {
          periodLabel: p.label,
          startDate: p.startDate,
          endDate: p.endDate,
          target: targetAmount,
          wonRevenue: actualWon,
          wonCount,
          achievement,
        };
      })
    );

    res.status(STATUS_CODES.OK).json({
      success: true,
      history: historyData,
      currency: DEFAULT_CURRENCY,
    });
  } catch (error: any) {
    next(error);
  }
};
