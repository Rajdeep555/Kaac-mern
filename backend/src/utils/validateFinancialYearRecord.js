import prisma from "../config/database.js";

export const createRecordAccessError = (message, statusCode = 403) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

export const validateFinancialYearRecord = async (
  originalDate,
  db = prisma,
) => {
  const config = await db.financialYearAccess.findUnique({ where: { id: 1 } });
  if (!config)
    throw createRecordAccessError(
      "Financial year has not been configured. Contact your administrator.",
      409,
    );
  if (!(originalDate instanceof Date) || Number.isNaN(originalDate.getTime())) {
    throw createRecordAccessError("Record has no valid date and is locked.");
  }
  const date = originalDate.toISOString().slice(0, 10);
  const start = config.startDate.toISOString().slice(0, 10);
  const end = config.endDate.toISOString().slice(0, 10);
  if (date < start || date > end) {
    throw createRecordAccessError(
      `Record is locked. Only financial year ${config.financialYear} can be modified.`,
    );
  }
  return config;
};
