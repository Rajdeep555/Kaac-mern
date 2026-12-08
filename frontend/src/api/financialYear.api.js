import { http } from "./apiClient";

// Get active financial year configuration
export const getFinancialYearConfig = () => {
    return http.get("/financial-year/active");
};

// Save or update financial year configuration
export const updateFinancialYearConfig = async (data) => {
    return http.put("/financial-year/config", data);
};

// Get financial year configuration history
export const getFinancialYearHistory = () => {
    return http.get("/financial-year/history");
};