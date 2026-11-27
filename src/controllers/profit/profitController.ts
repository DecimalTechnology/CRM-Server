import type { Response, NextFunction } from "express";
import Deal from "../../models/dealModel.js";
import Admin from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { resolveReportingPeriod } from "../../utils/salesCalculations.js";
import { DEFAULT_CURRENCY } from "../../constants/salesConstants.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";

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

export const getProfitAnalytics = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const isSuperAdmin = req.admin?.role === "super_admin";
    const currentUserId = req.admin?._id;

    // Period resolution
    const period = resolveReportingPeriod(req.query);

    const query: any = { stage: "Won" };
    if (!isSuperAdmin) {
      query.owner = currentUserId;
    }

    // Fetch Won Deals in period
    const wonDeals = await Deal.find(query)
      .populate("owner", "name email role")
      .populate("leadId", "name company")
      .populate("contactId", "name company")
      .sort({ actualClosedDate: -1, updatedAt: -1 });

    const filteredWonDeals = wonDeals.filter((d) => {
      const closedAt = d.actualClosedDate || d.updatedAt;
      return closedAt >= period.startDate && closedAt <= period.endDate;
    });

    // 1. Overall Profit Totals
    const totalRevenue = filteredWonDeals.reduce((sum, d) => sum + (d.dealValue || 0), 0);
    const totalCost = filteredWonDeals.reduce((sum, d) => {
      const ratio = SERVICE_COST_RATIOS[d.service] || 0.35;
      return sum + d.dealValue * ratio;
    }, 0);
    const netProfit = totalRevenue - totalCost;
    const profitMarginPercent = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 100) : 65;

    // 2. Open Pipeline Potential Profit
    const openQuery: any = { stage: { $nin: ["Won", "Lost"] } };
    if (!isSuperAdmin) openQuery.owner = currentUserId;
    const openDeals = await Deal.find(openQuery);
    const openPipelineValue = openDeals.reduce((sum, d) => sum + (d.dealValue || 0), 0);
    const projectedOpenProfit = Math.round(openPipelineValue * (profitMarginPercent / 100));

    // 3. Service Profitability Matrix
    const serviceMap = new Map<string, { count: number; revenue: number }>();
    filteredWonDeals.forEach((d) => {
      const srv = d.service || "Other Services";
      const existing = serviceMap.get(srv) || { count: 0, revenue: 0 };
      existing.count += 1;
      existing.revenue += d.dealValue || 0;
      serviceMap.set(srv, existing);
    });

    const serviceProfitability = Array.from(serviceMap.entries()).map(([service, val]) => {
      const costRatio = SERVICE_COST_RATIOS[service] || 0.35;
      const cost = Math.round(val.revenue * costRatio);
      const profit = val.revenue - cost;
      const margin = val.revenue > 0 ? Math.round((profit / val.revenue) * 100) : 65;

      return {
        service,
        dealCount: val.count,
        revenue: val.revenue,
        cost,
        netProfit: profit,
        marginPercent: margin,
      };
    }).sort((a, b) => b.netProfit - a.netProfit);

    // 4. Salesperson Profit Contribution
    const allAdmins = await Admin.find().select("name email role");
    const teamProfitContribution = allAdmins.map((adm) => {
      const admDeals = filteredWonDeals.filter(
        (d) => String((d.owner as any)?._id || d.owner) === String(adm._id)
      );
      const rev = admDeals.reduce((sum, d) => sum + (d.dealValue || 0), 0);
      const cost = admDeals.reduce((sum, d) => {
        const ratio = SERVICE_COST_RATIOS[d.service] || 0.35;
        return sum + d.dealValue * ratio;
      }, 0);
      const profit = rev - cost;
      const margin = rev > 0 ? Math.round((profit / rev) * 100) : 0;

      return {
        adminId: adm._id,
        name: adm.name,
        email: adm.email,
        role: adm.role,
        dealsCount: admDeals.length,
        revenue: rev,
        cost: Math.round(cost),
        netProfit: Math.round(profit),
        marginPercent: margin,
      };
    }).filter((t) => t.dealsCount > 0 || isSuperAdmin)
      .sort((a, b) => b.netProfit - a.netProfit);

    // 5. Monthly Profit Trends (Last 6 Months)
    const monthlyTrends: any[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const mDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const mStart = new Date(Date.UTC(mDate.getUTCFullYear(), mDate.getUTCMonth(), 1, 0, 0, 0, 0));
      const mEnd = new Date(Date.UTC(mDate.getUTCFullYear(), mDate.getUTCMonth() + 1, 0, 23, 59, 59, 999));

      const monthDeals = wonDeals.filter((d) => {
        const closedAt = d.actualClosedDate || d.updatedAt;
        return closedAt >= mStart && closedAt <= mEnd;
      });

      const mRev = monthDeals.reduce((sum, d) => sum + (d.dealValue || 0), 0);
      const mCost = monthDeals.reduce((sum, d) => {
        const ratio = SERVICE_COST_RATIOS[d.service] || 0.35;
        return sum + d.dealValue * ratio;
      }, 0);
      const mProfit = mRev - mCost;
      const mMargin = mRev > 0 ? Math.round((mProfit / mRev) * 100) : 0;

      const label = mStart.toLocaleDateString("en-US", { month: "short", year: "numeric" });
      monthlyTrends.push({
        label,
        month: mStart.getUTCMonth() + 1,
        year: mStart.getUTCFullYear(),
        revenue: mRev,
        cost: Math.round(mCost),
        netProfit: Math.round(mProfit),
        marginPercent: mMargin,
        dealsCount: monthDeals.length,
      });
    }

    // 6. Top Profit-Generating Deals
    const topDeals = filteredWonDeals.slice(0, 5).map((d) => {
      const costRatio = SERVICE_COST_RATIOS[d.service] || 0.35;
      const cost = Math.round(d.dealValue * costRatio);
      const profit = d.dealValue - cost;
      const margin = d.dealValue > 0 ? Math.round((profit / d.dealValue) * 100) : 0;

      return {
        id: d._id,
        title: d.title,
        service: d.service,
        dealValue: d.dealValue,
        cost,
        profit,
        marginPercent: margin,
        ownerName: (d.owner as any)?.name || "Unassigned",
        closedDate: d.actualClosedDate || d.updatedAt,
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
      },
      currency: DEFAULT_CURRENCY,
      metrics: {
        totalRevenue,
        totalCost: Math.round(totalCost),
        netProfit: Math.round(netProfit),
        profitMarginPercent,
        projectedOpenProfit,
        openPipelineValue,
        wonDealsCount: filteredWonDeals.length,
      },
      serviceProfitability,
      teamProfitContribution,
      monthlyTrends,
      topDeals,
    });
  } catch (error) {
    next(error);
  }
};

