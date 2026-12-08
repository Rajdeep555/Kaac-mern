import { Prisma } from "@prisma/client";
import prisma from "../../config/database.js";
import { getFinancialYearRange } from "./financialYear.config.js";

const ACCESS_ID = 1;

// Create custom error
const createError = (message, statusCode) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

// Format configuration
const formatConfig = (config) => {
    if (!config) return null;

    return {
        financialYear: config.financialYear,
        startDate: config.startDate.toISOString().slice(0, 10),
        endDate: config.endDate.toISOString().slice(0, 10),
        version: config.version,
        updatedBy: config.updatedBy,
        updatedAt: config.updatedAt.toISOString(),

        rules: config.rules.map((rule) => ({
            formKey: rule.formKey,
            fieldKey: rule.fieldKey,
            isRestricted: rule.isRestricted,
        })),
    };
};


// GET ACTIVE FINANCIAL YEAR
export const getActiveFinancialYear = async () => {
    const config = await prisma.financialYearAccess.findUnique({
        where: { id: ACCESS_ID },
        include: { rules: true },
    });

    return formatConfig(config);
};


// SAVE FINANCIAL YEAR CONFIGURATION
export const saveFinancialYearConfiguration = async (data, adminId) => {

    const { financialYear, rules, version } = data;

    const range = getFinancialYearRange(financialYear);

    const startDate = new Date(`${range.startDate}T00:00:00.000Z`);
    const endDate = new Date(`${range.endDate}T00:00:00.000Z`);

    const dateRules = rules.map((rule) => ({
        formKey: rule.formKey,
        fieldKey: rule.fieldKey,
        isRestricted: rule.isRestricted,
    }));

    try {

        return await prisma.$transaction(async (tx) => {

            // Get existing configuration
            const existing = await tx.financialYearAccess.findUnique({
                where: { id: ACCESS_ID },
                include: { rules: true },
            });

            // Prevent outdated updates
            if ((existing?.version ?? 0) !== version) {
                throw createError(
                    "Configuration has changed. Refresh and try again.",
                    409
                );
            }

            let config;

            // Create initial configuration
            if (!existing) {

                config = await tx.financialYearAccess.create({
                    data: {
                        id: ACCESS_ID,
                        financialYear,
                        startDate,
                        endDate,
                        updatedBy: adminId,
                        version: 1,

                        rules: {
                            createMany: {
                                data: dateRules,
                            },
                        },
                    },
                    include: { rules: true },
                });

            } else {

                // Update configuration and date rules
                config = await tx.financialYearAccess.update({
                    where: {
                        id: ACCESS_ID,
                        version,
                    },
                    data: {
                        financialYear,
                        startDate,
                        endDate,
                        updatedBy: adminId,

                        version: {
                            increment: 1,
                        },

                        rules: {
                            deleteMany: {},
                            createMany: {
                                data: dateRules,
                            },
                        },
                    },
                    include: { rules: true },
                });

            }

            const formattedConfig = formatConfig(config);

            // Save configuration history
            await tx.financialYearAccessLog.create({
                data: {
                    accessId: ACCESS_ID,

                    previousConfig: existing
                        ? formatConfig(existing)
                        : Prisma.DbNull,

                    newConfig: formattedConfig,

                    changedBy: adminId,
                },
            });

            return formattedConfig;

        }, {
            maxWait: 10000,
            timeout: 30000,
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });

    } catch (error) {

        if (
            error.code === "P2034" ||
            error.code === "P2002" ||
            error.code === "P2025"
        ) {
            throw createError(
                "Configuration has changed. Refresh and try again.",
                409
            );
        }

        if (error.code === "P2028") {
            console.error("Financial year transaction error:", error);

            throw createError(
                "Database transaction failed. Reload the configuration and try again.",
                503
            );
        }

        throw error;
    }
};


// GET FINANCIAL YEAR HISTORY
export const getFinancialYearHistory = async () => {
    return prisma.financialYearAccessLog.findMany({
        where: { accessId: ACCESS_ID },
        orderBy: { createdAt: "desc" },
        take: 100,
    });
};