import { useContext } from "react";
import { FinancialYearAccessContext } from "../context/FinancialYearContext";

export const useFinancialYearAccess = () => {

    const context = useContext(FinancialYearAccessContext);

    if (!context) {
        throw new Error(
            "useFinancialYearAccess must be used inside FinancialYearAccessProvider"
        );
    }

    const {
        config,
        loading,
        error,
        refreshConfig,
        applyConfig,
    } = context;


    // Check whether a particular date field is restricted
    const isFieldRestricted = (formKey, fieldKey) => {

        const rule = config?.rules?.find(
            (rule) =>
                rule.formKey === formKey &&
                rule.fieldKey === fieldKey
        );

        return rule?.isRestricted ?? null;
    };


    // Get minimum and maximum date limits
    const getDateLimits = (formKey, fieldKey) => {

        const restricted = isFieldRestricted(
            formKey,
            fieldKey
        );

        // Block date input if configuration is unavailable
        if (!config || error || restricted === null) {
            return {
                disabled: true,
            };
        }

        // No financial year restriction
        if (!restricted) {
            return {};
        }

        // Apply financial year restrictions
        return {
            min: config.startDate,
            max: config.endDate,
        };
    };


    // Validate date against financial year configuration
    const validateDate = (
        formKey,
        fieldKey,
        value,
        options = {}
    ) => {

        // Check configuration availability
        if (!config || error) {
            return "Financial year configuration is unavailable";
        }

        const restricted = isFieldRestricted(
            formKey,
            fieldKey
        );

        // Check whether the field has a configured rule
        if (restricted === null) {
            return "Date field configuration is missing";
        }

        // Required-field validation is handled separately
        if (!value) {
            return null;
        }

        // Validate date format
        if (
            typeof value !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(value)
        ) {
            return "Invalid date";
        }

        // Validate actual calendar date
        const parsed = new Date(
            `${value}T00:00:00.000Z`
        );

        if (
            Number.isNaN(parsed.getTime()) ||
            parsed.toISOString().slice(0, 10) !== value
        ) {
            return "Invalid date";
        }

        // OPTION B:
        // Allow unchanged historical dates during editing
        if (
            options.isEditMode &&
            value === options.originalValue
        ) {
            return null;
        }

        // Validate restricted dates
        if (
            restricted &&
            (
                value < config.startDate ||
                value > config.endDate
            )
        ) {
            return `Date must be between ${config.startDate} and ${config.endDate}`;
        }

        // Date is valid
        return null;
    };


    return {
        config,

        loading,

        error,

        isConfigured: Boolean(config),

        financialYear: config?.financialYear ?? null,

        startDate: config?.startDate ?? null,

        endDate: config?.endDate ?? null,

        refreshConfig,

        applyConfig,

        isFieldRestricted,

        getDateLimits,

        validateDate,
    };
};