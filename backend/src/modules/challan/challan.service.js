import prisma from "../../config/database.js";
import logger from "../../utils/logger.js";
import { Prisma } from "@prisma/client";
import {
    validateFinancialYearRecord,
    createRecordAccessError,
} from "../../utils/validateFinancialYearRecord.js";

const isRestricted = (role, hasPermission) =>
    role === "CASHIER" && !hasPermission;
const transactionOptions = {
    maxWait: 10000,
    timeout: 30000,
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
};
const parseId = (id) => {
    const value = Number(id);
    if (!Number.isInteger(value) || value <= 0)
        throw createRecordAccessError("Invalid challan id", 400);
    return value;
};
const challanData = (data) => ({
    counterfoilNo: data.counterfoilNo,
    counterfoilDate: data.counterfoilDate ? new Date(data.counterfoilDate) : null,
    challanNo: data.challanNo,
    challanDate: data.challanDate ? new Date(data.challanDate) : null,
    challanType: data.challanType,
    departmentId: data.departmentId,
    divisionId: data.divisionId,
    ddoId: data.ddoId,
    majorHead: data.majorHead,
    subMajorHead: data.subMajorHead,
    minorHead: data.minorHead,
    subHead: data.subHead,
    subSubHead: data.subSubHead,
    detailHead: data.detailHead,
    treasuryCode: data.treasuryCode,
    treasuryChallanNo: data.treasuryChallanNo,
    treasuryChallanDate: data.treasuryChallanDate
        ? new Date(data.treasuryChallanDate)
        : null,
    amount: data.amount,
    remarks: data.remarks,
});
const include = { department: true, division: true, ddo: true, user: true };
const handleMutationError = (error) => {
    if (error.code === "P2034")
        throw createRecordAccessError(
            "Concurrent change detected. Refresh and try again.",
            409,
        );
    if (error.code === "P2028")
        throw createRecordAccessError(
            "Database transaction failed. Refresh and try again.",
            503,
        );
    throw error;
};

export const createChallan = async (data) => {
    try {
        return await prisma.challan.create({
            data: { cashierId: data.cashierId, ...challanData(data) },
            include,
        });
    } catch (error) {
        logger.error("Create Challan Error:", error);
        throw error;
    }
};

export const updateChallan = async (
    id,
    data,
    userId,
    role,
    canEditAllEntries,
) => {
    try {
        const challanId = parseId(id);
        return await prisma.$transaction(async (tx) => {
            const existing = await tx.challan.findFirst({
                where: {
                    id: challanId,
                    ...(isRestricted(role, canEditAllEntries) && { cashierId: userId }),
                },
            });
            if (!existing)
                throw createRecordAccessError("Challan not found or access denied");
            if (role === "CASHIER") {
                const config = await validateFinancialYearRecord(
                    existing.challanDate,
                    tx,
                );
                // Prevent moving an editable record into a locked year.
                const nextDate = data.challanDate ? new Date(data.challanDate) : null;
                if (!nextDate || Number.isNaN(nextDate.getTime()))
                    throw createRecordAccessError(
                        "A valid challan date is required",
                        400,
                    );
                const date = nextDate.toISOString().slice(0, 10);
                if (
                    date < config.startDate.toISOString().slice(0, 10) ||
                    date > config.endDate.toISOString().slice(0, 10)
                )
                    throw createRecordAccessError(
                        "Challan date must remain within the active financial year",
                        400,
                    );
            }
            return await tx.challan.update({
                where: { id: challanId },
                data: challanData(data),
            });
        }, transactionOptions);
    } catch (error) {
        logger.error("Update Challan Error:", error);
        handleMutationError(error);
    }
};

export const getChallanById = async (id, userId, role, canViewAllEntries) => {
    try {
        const challan = await prisma.challan.findFirst({
            where: {
                id: Number(id),
                isActive: true,
                ...(isRestricted(role, canViewAllEntries) && { cashierId: userId }),
            },
            include,
        });
        if (!challan) throw new Error("Challan not found or access denied");
        return challan;
    } catch (error) {
        logger.error("Get Challan By ID Error:", error);
        throw error;
    }
};

export const deleteChallan = async (id, userId, role, canDeleteAllEntries) => {
    try {
        const challanId = parseId(id);
        return await prisma.$transaction(async (tx) => {
            const existing = await tx.challan.findUnique({
                where: { id: challanId },
            });
            if (!existing) throw createRecordAccessError("Challan not found", 404);
            if (role === "CASHIER") {
                if (
                    isRestricted(role, canDeleteAllEntries) &&
                    existing.cashierId !== userId
                )
                    throw createRecordAccessError(
                        "You cannot delete another cashier's challan",
                    );
                await validateFinancialYearRecord(existing.challanDate, tx);
            }
            return await tx.challan.delete({ where: { id: challanId } });
        }, transactionOptions);
    } catch (error) {
        logger.error("Delete Challan Error:", error);
        handleMutationError(error);
    }
};

export const getAllChallans = async ({
    page = 1,
    limit = 10,
    departmentId,
    challanType,
    userId,
    role,
    canViewAllEntries,
}) => {
    console.log("DEBUG getAllChallans:", { role, canViewAllEntries, userId });
    try {
        const skip = (page - 1) * limit;
        const where = {
            isActive: true,
            ...(departmentId && { departmentId: Number(departmentId) }),
            ...(challanType && { challanType }),
            ...(isRestricted(role, canViewAllEntries) && { cashierId: userId }),
        };
        const [challans, total] = await prisma.$transaction([
            prisma.challan.findMany({
                where,
                skip,
                take: Number(limit),
                orderBy: { createdAt: "desc" },
                include,
            }),
            prisma.challan.count({ where }),
        ]);
        return {
            data: challans,
            meta: {
                total,
                page: Number(page),
                limit: Number(limit),
                totalPages: Math.ceil(total / limit),
            },
        };
    } catch (error) {
        logger.error("Get All Challans Error:", error);
        throw error;
    }
};
