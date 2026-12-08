import { z } from "zod";

import {
    getDefaultRules,
    getFinancialYearRange,
} from "./financialYear.config.js";


const defaultRules = getDefaultRules();

const allowedKeys = new Set(
    defaultRules.map(
        (rule) => `${rule.formKey}.${rule.fieldKey}`
    )
);


const ruleSchema = z.object({
    formKey: z.string(),
    fieldKey: z.string(),
    isRestricted: z.boolean(),
}).strict();


export const financialYearConfigSchema = z.object({

    financialYear: z.string()
        .regex(/^\d{4}-\d{4}$/, "Invalid financial year")
        .refine((value) => {
            const [start, end] = value
                .split("-")
                .map(Number);

            return start >= 2023 &&
                start <= 9998 &&
                end === start + 1;

        }, "Invalid financial year range"),

    startDate: z.string(),

    endDate: z.string(),

    version: z.number().int().nonnegative(),

    rules: z.array(ruleSchema)
        .length(defaultRules.length),

}).strict().superRefine((data, ctx) => {

    const range = getFinancialYearRange(
        data.financialYear
    );

    if (data.startDate !== range.startDate) {
        ctx.addIssue({
            code: "custom",
            path: ["startDate"],
            message: "Invalid start date",
        });
    }

    if (data.endDate !== range.endDate) {
        ctx.addIssue({
            code: "custom",
            path: ["endDate"],
            message: "Invalid end date",
        });
    }

    const receivedKeys = new Set();

    data.rules.forEach((rule, index) => {

        const key = `${rule.formKey}.${rule.fieldKey}`;

        if (!allowedKeys.has(key)) {
            ctx.addIssue({
                code: "custom",
                path: ["rules", index],
                message: `Unknown date field: ${key}`,
            });
        }

        if (receivedKeys.has(key)) {
            ctx.addIssue({
                code: "custom",
                path: ["rules", index],
                message: `Duplicate date field: ${key}`,
            });
        }

        receivedKeys.add(key);
    });

    for (const key of allowedKeys) {

        if (!receivedKeys.has(key)) {
            ctx.addIssue({
                code: "custom",
                path: ["rules"],
                message: `Missing date field: ${key}`,
            });
        }
    }
});