import prisma from "../config/database.js";

import {
    FINANCIAL_YEAR_FIELDS,
} from "../modules/financialYear/financialYear.config.js";


const createError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};


// Normalize and validate date
const normalizeDate = (value) => {

    if (value instanceof Date) {

        if (Number.isNaN(value.getTime())) {
            return null;
        }

        return value.toISOString().slice(0, 10);
    }

    if (typeof value !== "string") {
        return null;
    }

    const match = value.match(
        /^(\d{4}-\d{2}-\d{2})(?:T.+)?$/
    );

    if (!match) return null;

    const dateOnly = match[1];

    const parsed = new Date(
        `${dateOnly}T00:00:00.000Z`
    );

    if (
        Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== dateOnly
    ) {
        return null;
    }

    if (value !== dateOnly) {

        const timestamp = new Date(value);

        if (Number.isNaN(timestamp.getTime())) {
            return null;
        }

        return timestamp.toISOString().slice(0, 10);
    }

    return dateOnly;
};


// Main validator
export const validateFinancialYear = async (
    formKey,
    data,
    db = prisma
) => {

    // Validate module
    if (!Object.hasOwn(FINANCIAL_YEAR_FIELDS, formKey)) {

        throw createError(
            `Invalid financial year module: ${formKey}`,
            500
        );
    }


    // Get active configuration
    const config = await db.financialYearAccess.findUnique({
        where: {
            id: 1,
        },
        include: {
            rules: true,
        },
    });


    if (!config) {

        throw createError(
            "Financial year has not been configured. Contact your administrator.",
            409
        );
    }


    const startDate = config.startDate
        .toISOString().slice(0, 10);

    const endDate = config.endDate
        .toISOString().slice(0, 10);


    // Get rules for this form
    const rules = config.rules.filter(
        (rule) => rule.formKey === formKey
    );


    const expectedFields = Object.keys(
        FINANCIAL_YEAR_FIELDS[formKey]
    );


    // Check configuration completeness
    if (
        rules.length !== expectedFields.length ||
        expectedFields.some(
            (field) => !rules.some(
                (rule) => rule.fieldKey === field
            )
        )
    ) {

        throw createError(
            "Financial year configuration is incomplete.",
            409
        );
    }


    // Validate date fields
    for (const rule of rules) {

        const value = data[rule.fieldKey];

        if (
            value === undefined ||
            value === null ||
            value === ""
        ) {
            continue;
        }

        const label =
            FINANCIAL_YEAR_FIELDS[formKey][rule.fieldKey].label;

        const date = normalizeDate(value);

        if (!date) {
            throw createError(`${label} is invalid`);
        }


        // Skip unrestricted fields
        if (!rule.isRestricted) {
            continue;
        }


        // Check financial year limits
        if (date < startDate || date > endDate) {

            throw createError(
                `${label} must be between ${startDate} and ${endDate} (FY ${config.financialYear})`
            );
        }
    }


    return {
        financialYear: config.financialYear,
        startDate,
        endDate,
        version: config.version,
    };
};