import { useFinancialYearAccess } from "./useFinancialYearAccess";

const normalize = (value) => {
    if (typeof value !== "string") return null;
    const date = value.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const parsed = new Date(`${date}T00:00:00.000Z`);
    return Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== date
        ? null
        : date;
};

export const useFinancialYearRecordAccess = () => {
    const { config, loading, error, refreshConfig } = useFinancialYearAccess();
    const start = normalize(config?.startDate);
    const end = normalize(config?.endDate);
    const ready = !loading && !error && Boolean(start && end && start <= end);
    const canModify = (value) => {
        const date = normalize(value);
        return Boolean(ready && date && date >= start && date <= end);
    };
    return {
        config,
        loading,
        error,
        ready,
        refreshConfig,
        canEdit: canModify,
        canDelete: canModify,
    };
};
