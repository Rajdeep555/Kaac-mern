import { useState, useEffect, useMemo } from "react";

import {
  FiSave,
  FiRefreshCw,
  FiInfo,
  FiCheckCircle,
  FiAlertCircle,
  FiCalendar,
  FiClock,
} from "react-icons/fi";

import FinancialYearStats from "../../components/FinancialYear/FinancialYearStats";

import FinancialYearSelector from "../../components/FinancialYear/FinancialYearSelector";

import DateFieldPermissions from "../../components/FinancialYear/DateFieldPermissions";

import { financialYearFields } from "../../data/financialYearFields";

import { useFinancialYearAccess } from "../../hooks/useFinancialYearAccess";

import { getFinancialYears } from "../../hooks/useFinancialYear";

import { updateFinancialYearConfig } from "../../api/financialYear.api";

// Create fresh copy of default field configuration
const getDefaultForms = () => {
  return financialYearFields.map((form) => ({
    ...form,

    fields: form.fields.map((field) => ({
      ...field,
    })),
  }));
};

// Get current financial year
const getCurrentFinancialYear = () => {
  const today = new Date();

  const currentYear = today.getFullYear();

  const currentMonth = today.getMonth();

  return currentMonth < 3 ? currentYear - 1 : currentYear;
};

// Convert saved rules into frontend form structure
const getFormsFromConfig = (config) => {
  return getDefaultForms().map((form) => ({
    ...form,

    fields: form.fields.map((field) => {
      const savedRule = config.rules.find(
        (rule) => rule.formKey === form.key && rule.fieldKey === field.key,
      );

      return {
        ...field,

        isRestricted: savedRule?.isRestricted ?? field.isRestricted,
      };
    }),
  }));
};

const FinancialYear = () => {
  const { config, loading, error, refreshConfig, applyConfig } =
    useFinancialYearAccess();

  // Local states

  const [financialYear, setFinancialYear] = useState(getCurrentFinancialYear);

  const [forms, setForms] = useState(getDefaultForms);

  const [version, setVersion] = useState(0);

  const [saving, setSaving] = useState(false);

  const [dirty, setDirty] = useState(false);

  const [initialized, setInitialized] = useState(false);

  const [message, setMessage] = useState("");

  const [saveError, setSaveError] = useState("");

  // Generate available financial years

  const financialYears = useMemo(() => {
    const currentFY = getCurrentFinancialYear();

    const years = getFinancialYears(2023).map((year) =>
      Number(year.split("-")[0]),
    );

    // Include next financial year
    years.push(currentFY + 1);

    // Include selected year
    years.push(financialYear);

    // Include active financial year
    if (config?.financialYear) {
      years.push(Number(config.financialYear.split("-")[0]));
    }

    return [...new Set(years)].sort((a, b) => b - a);
  }, [config?.financialYear, financialYear]);

  // Load saved configuration from backend

  useEffect(() => {
    if (loading || error || dirty || saving) {
      return;
    }

    if (config) {
      setFinancialYear(Number(config.financialYear.split("-")[0]));

      setForms(getFormsFromConfig(config));

      setVersion(config.version);
    } else {
      setFinancialYear(getCurrentFinancialYear());

      setForms(getDefaultForms());

      setVersion(0);
    }

    setInitialized(true);
  }, [config, loading, error, dirty, saving]);

  // Calculate statistics

  const totalForms = forms.length;

  const totalFields = forms.reduce(
    (total, form) => total + form.fields.length,
    0,
  );

  const restrictedFields = forms.reduce(
    (total, form) =>
      total + form.fields.filter((field) => field.isRestricted).length,
    0,
  );

  const unrestrictedFields = totalFields - restrictedFields;

  // Mark configuration as changed

  const markChanged = () => {
    setDirty(true);

    setMessage("");

    setSaveError("");
  };

  // Change financial year

  const handleFinancialYearChange = (year) => {
    setFinancialYear(year);

    markChanged();
  };

  // Toggle single date field

  const handleToggleField = (formKey, fieldKey) => {
    setForms((prevForms) =>
      prevForms.map((form) => {
        if (form.key !== formKey) {
          return form;
        }

        return {
          ...form,

          fields: form.fields.map((field) => {
            if (field.key !== fieldKey) {
              return field;
            }

            return {
              ...field,

              isRestricted: !field.isRestricted,
            };
          }),
        };
      }),
    );

    markChanged();
  };

  // Restrict or allow all fields of a module

  const handleUpdateAllFields = (formKey, isRestricted) => {
    setForms((prevForms) =>
      prevForms.map((form) => {
        if (form.key !== formKey) {
          return form;
        }

        return {
          ...form,

          fields: form.fields.map((field) => ({
            ...field,
            isRestricted,
          })),
        };
      }),
    );

    markChanged();
  };

  // Reset date permissions to default

  const handleReset = () => {
    const confirmed = window.confirm(
      "Reset all date field permissions to their default settings?",
    );

    if (!confirmed) return;

    setForms(getDefaultForms());

    markChanged();
  };

  // Reload saved configuration

  const handleReload = async () => {
    if (dirty) {
      const confirmed = window.confirm(
        "You have unsaved changes. Discard them and reload the saved configuration?",
      );

      if (!confirmed) return;
    }

    setDirty(false);

    setMessage("");

    setSaveError("");

    await refreshConfig();
  };

  // Save configuration to database

  const handleSave = async () => {
    if (saving || loading || error || !initialized) {
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to activate financial year ${financialYear}-${financialYear + 1} with the selected date permissions?`,
    );

    if (!confirmed) return;

    setSaving(true);

    setMessage("");

    setSaveError("");

    try {
      const payload = {
        financialYear: `${financialYear}-${financialYear + 1}`,

        startDate: `${financialYear}-04-01`,

        endDate: `${financialYear + 1}-03-31`,

        version,

        rules: forms.flatMap((form) =>
          form.fields.map((field) => ({
            formKey: form.key,

            fieldKey: field.key,

            isRestricted: field.isRestricted,
          })),
        ),
      };

      // API request

      const response = await updateFinancialYearConfig(payload);

      const savedConfig = response.data.data;

      // Update global context

      applyConfig(savedConfig);

      // Update local version

      setVersion(savedConfig.version);

      setDirty(false);

      setMessage(
        response.data.message ||
          "Financial year configuration saved successfully.",
      );
    } catch (error) {
      if (error.response?.status === 409) {
        setSaveError(
          "Another administrator has updated the configuration. Reload the saved configuration before trying again.",
        );
      } else {
        setSaveError(
          error.response?.data?.message ||
            "Failed to save financial year configuration.",
        );
      }
    } finally {
      setSaving(false);
    }
  };

  // Check whether another administrator changed the config

  const hasVersionConflict = dirty && (config?.version ?? 0) !== version;

  // Initial loading state

  if (!initialized && loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 rounded-full border-4 border-slate-200 border-t-[#0f2744] animate-spin" />

          <p className="text-sm text-slate-500">
            Loading financial year configuration...
          </p>
        </div>
      </div>
    );
  }

  // Initial error state

  if (!initialized && error) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-xl p-6">
          <div className="flex items-center gap-3 text-red-700">
            <FiAlertCircle size={22} />

            <p>{error}</p>
          </div>

          <button
            type="button"
            onClick={refreshConfig}
            className="mt-4 bg-[#0f2744] text-white px-4 py-2 rounded-lg">
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6 bg-[#f4f6f9] min-h-screen">
      {/* Page Header */}

      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0f2744]">
            Financial Year Management
          </h1>

          <p className="text-sm text-slate-500 mt-1">
            Configure financial year access and date field restrictions.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleReload}
            disabled={saving || loading}
            className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-lg text-slate-700 disabled:opacity-50">
            <FiRefreshCw className={loading ? "animate-spin" : ""} />
            Reload
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={saving || loading}
            className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-lg text-slate-700 disabled:opacity-50">
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Active Configuration */}

      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#0f2744] text-white flex items-center justify-center">
              <FiCalendar size={23} />
            </div>

            <div>
              <p className="text-sm text-slate-500">
                Currently Active Financial Year
              </p>

              <h2 className="text-xl font-semibold text-[#0f2744]">
                {config?.financialYear || "Not Configured"}
              </h2>
            </div>
          </div>

          {config && (
            <div className="flex flex-wrap gap-6">
              <div>
                <p className="text-xs text-slate-500">Configuration Version</p>

                <p className="font-medium text-slate-700">
                  Version {config.version}
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-500">Last Updated</p>

                <p className="text-sm font-medium text-slate-700">
                  {new Date(config.updatedAt).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* First Time Configuration */}

      {!config && !error && (
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800">
          <FiInfo size={21} className="shrink-0 mt-0.5" />

          <div>
            <p className="font-semibold">Initial Configuration Required</p>

            <p className="text-sm mt-1">
              No financial year has been configured yet. Select a financial year
              and save the date permissions to create the initial configuration.
            </p>
          </div>
        </div>
      )}

      {/* Unsaved Changes */}

      {dirty && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800">
          <FiClock size={20} />

          <p className="text-sm">
            You have unsaved changes. Save the configuration to activate them.
          </p>
        </div>
      )}

      {/* Version Conflict */}

      {hasVersionConflict && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700">
          <p className="font-semibold">Configuration Updated Elsewhere</p>

          <p className="text-sm mt-1">
            Another administrator has changed the active configuration. Reload
            before saving your changes.
          </p>
        </div>
      )}

      {/* Statistics */}

      <FinancialYearStats
        financialYear={financialYear}
        totalForms={totalForms}
        restrictedFields={restrictedFields}
        unrestrictedFields={unrestrictedFields}
      />

      {/* Financial Year Selector */}

      <FinancialYearSelector
        financialYear={financialYear}
        financialYears={financialYears}
        onChange={handleFinancialYearChange}
        disabled={saving || !initialized}
      />

      {/* Date Field Permissions */}

      <DateFieldPermissions
        forms={forms}
        onToggleField={handleToggleField}
        onUpdateAllFields={handleUpdateAllFields}
        disabled={saving || !initialized}
      />

      {/* Important Information */}

      <div className="flex items-start gap-4 bg-blue-50 border border-blue-200 rounded-xl p-5">
        <FiInfo size={24} className="text-blue-700 shrink-0 mt-1" />

        <div>
          <h3 className="font-semibold text-blue-900">Important Information</h3>

          <p className="text-sm text-blue-800 leading-6 mt-1">
            Restricted date fields will only accept dates between{" "}
            <strong>01 April {financialYear}</strong> and{" "}
            <strong>31 March {financialYear + 1}</strong> after cashier
            restrictions are enabled. Unrestricted fields will not have
            financial year limitations but will still follow other validation
            rules. Existing accounting records will not be modified by changing
            this configuration.
          </p>
        </div>
      </div>

      {/* Configuration Summary */}

      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div>
            <h3 className="font-semibold text-[#0f2744] text-lg">
              Configuration Summary
            </h3>

            <p className="text-sm text-slate-500 mt-1">
              {totalForms} modules · {totalFields} date fields ·{" "}
              {restrictedFields} restricted · {unrestrictedFields} unrestricted
            </p>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={
              saving ||
              loading ||
              Boolean(error) ||
              !initialized ||
              hasVersionConflict ||
              (!dirty && Boolean(config))
            }
            className="flex items-center justify-center gap-3 bg-[#0f2744] hover:bg-[#193a60] text-white rounded-lg px-6 py-4 font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
            {saving ? (
              <div className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
            ) : (
              <FiSave size={21} />
            )}

            {saving ? "Saving Configuration..." : "Save Configuration"}
          </button>
        </div>

        {/* Success Message */}

        {message && (
          <div className="mt-5 flex items-center gap-3 bg-green-50 border border-green-200 rounded-lg p-4 text-green-700">
            <FiCheckCircle size={21} className="shrink-0" />

            <p>{message}</p>
          </div>
        )}

        {/* Error Message */}

        {(saveError || error) && (
          <div className="mt-5 flex items-start gap-3 bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">
            <FiAlertCircle size={21} className="shrink-0" />

            <p>{saveError || error}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default FinancialYear;
