import { TargetType } from "../constants/salesConstants.js";

export interface PeriodRange {
  startDate: Date;
  endDate: Date;
  label: string;
  targetType: TargetType;
  year: number;
  month?: number;
  quarter?: number;
}

/**
 * Resolves period boundaries in UTC.
 * Default is current UTC month.
 */
export function resolveReportingPeriod(query: {
  targetType?: string;
  year?: string | number;
  month?: string | number;
  quarter?: string | number;
  startDate?: string;
  endDate?: string;
}): PeriodRange {
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth(); // 0-indexed

  // If custom dates are explicitly provided
  if (query.startDate && query.endDate) {
    const start = new Date(query.startDate);
    const end = new Date(query.endDate);
    if (!isNaN(start.getTime()) && !isNaN(end.getTime()) && end >= start) {
      return {
        startDate: start,
        endDate: end,
        label: `${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)}`,
        targetType: (query.targetType as TargetType) || "Monthly",
        year: start.getUTCFullYear(),
      };
    }
  }

  const year = query.year ? parseInt(String(query.year), 10) : currentYear;
  const targetType = (query.targetType as TargetType) || "Monthly";

  if (targetType === "Yearly") {
    const startDate = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
    const endDate = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
    return {
      startDate,
      endDate,
      label: `Year ${year}`,
      targetType: "Yearly",
      year,
    };
  }

  if (targetType === "Quarterly") {
    let quarter = query.quarter ? parseInt(String(query.quarter), 10) : Math.floor(currentMonth / 3) + 1;
    if (quarter < 1 || quarter > 4) quarter = 1;

    const startMonth = (quarter - 1) * 3;
    const endMonth = startMonth + 2;
    const startDate = new Date(Date.UTC(year, startMonth, 1, 0, 0, 0, 0));
    // Day 0 of next month is the last day of endMonth
    const endDate = new Date(Date.UTC(year, endMonth + 1, 0, 23, 59, 59, 999));

    return {
      startDate,
      endDate,
      label: `Q${quarter} ${year}`,
      targetType: "Quarterly",
      year,
      quarter,
    };
  }

  // Monthly default
  let month = query.month !== undefined ? parseInt(String(query.month), 10) : currentMonth + 1;
  if (month < 1 || month > 12) month = currentMonth + 1;

  const monthIdx = month - 1;
  const startDate = new Date(Date.UTC(year, monthIdx, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(year, monthIdx + 1, 0, 23, 59, 59, 999));

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  return {
    startDate,
    endDate,
    label: `${monthNames[monthIdx]} ${year}`,
    targetType: "Monthly",
    year,
    month,
  };
}

