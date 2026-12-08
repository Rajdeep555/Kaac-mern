import { createContext, useState, useEffect, useCallback, useRef } from "react";

import { getFinancialYearConfig } from "../api/financialYear.api";

export const FinancialYearAccessContext = createContext(null);

export const FinancialYearAccessProvider = ({ children }) => {
  const [config, setConfig] = useState(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState(null);

  const requestId = useRef(0);

  // Fetch configuration from backend
  const refreshConfig = useCallback(async () => {
    const currentRequest = ++requestId.current;

    setLoading(true);
    setError(null);

    try {
      const response = await getFinancialYearConfig();

      const data = response.data.data;

      if (currentRequest === requestId.current) {
        setConfig(data);
      }

      return data;
    } catch (error) {
      if (currentRequest === requestId.current) {
        setConfig(null);

        setError(
          error.response?.data?.message ||
            "Failed to load financial year configuration",
        );
      }

      return null;
    } finally {
      if (currentRequest === requestId.current) {
        setLoading(false);
      }
    }
  }, []);

  // Update global configuration after saving
  const applyConfig = useCallback((newConfig) => {
    requestId.current++;

    setConfig(newConfig);

    setLoading(false);

    setError(null);
  }, []);

  useEffect(() => {
    refreshConfig();

    // Refresh configuration every 60 seconds
    const interval = setInterval(refreshConfig, 60000);

    // Refresh when browser window gains focus
    window.addEventListener("focus", refreshConfig);

    return () => {
      clearInterval(interval);

      window.removeEventListener("focus", refreshConfig);

      requestId.current++;
    };
  }, [refreshConfig]);

  return (
    <FinancialYearAccessContext.Provider
      value={{
        config,
        loading,
        error,
        refreshConfig,
        applyConfig,
      }}>
      {children}
    </FinancialYearAccessContext.Provider>
  );
};
