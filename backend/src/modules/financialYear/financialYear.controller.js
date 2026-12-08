import {
    getActiveFinancialYear,
    saveFinancialYearConfiguration,
    getFinancialYearHistory,
} from "./financialYear.service.js";

import {
    financialYearConfigSchema,
} from "./financialYear.validation.js";


// Error handler
const handleError = (res, error) => {

    console.error("Financial Year Error:", error);

    return res.status(error.statusCode || 500).json({
        success: false,

        message: error.statusCode
            ? error.message
            : "Internal server error",
    });
};


// GET ACTIVE FINANCIAL YEAR
export const getActiveConfig = async (req, res) => {

    try {

        const data = await getActiveFinancialYear();

        return res.status(200).json({
            success: true,
            data,
        });

    } catch (error) {
        return handleError(res, error);
    }
};


// SAVE CONFIGURATION
export const saveConfig = async (req, res) => {

    try {

        const validation =
            financialYearConfigSchema.safeParse(req.body);

        if (!validation.success) {

            return res.status(400).json({
                success: false,
                message: "Invalid configuration",
                errors: validation.error.flatten().fieldErrors,
            });
        }

        const adminId = req.user.id;

        const data = await saveFinancialYearConfiguration(
            validation.data,
            adminId
        );

        return res.status(200).json({
            success: true,
            message: "Financial year configuration saved successfully",
            data,
        });

    } catch (error) {
        return handleError(res, error);
    }
};


// GET CONFIGURATION HISTORY
export const getHistory = async (req, res) => {

    try {

        const data = await getFinancialYearHistory();

        return res.status(200).json({
            success: true,
            data,
        });

    } catch (error) {
        return handleError(res, error);
    }
};