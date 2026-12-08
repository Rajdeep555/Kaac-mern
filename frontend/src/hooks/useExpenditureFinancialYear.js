import { useEffect } from "react";
import { useFinancialYearAccess } from "./useFinancialYearAccess";
import { getFinancialYears } from "./useFinancialYear";

const KEY = "Expenditure";
export const DATE_FIELDS = [
  "voucherDate",
  "requisitionDate",
  "chequeIssueDate",
  "treasuryDate",
];
export const monthFromDate = (date) => date?.slice(5, 7) || "";
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const monthBounds = (fy, month) => {
  if (!/^\d{4}-\d{4}$/.test(fy || "") || !/^(0[1-9]|1[0-2])$/.test(month || ""))
    return {};
  const [a, b] = fy.split("-").map(Number);
  if (b !== a + 1) return {};
  const y = Number(month) >= 4 ? a : b;
  return {
    min: `${y}-${month}-01`,
    max: `${y}-${month}-${new Date(y, Number(month), 0).getDate()}`,
  };
};
export function useExpenditureFinancialYear(
  { watch, setValue },
  isEditMode,
  original,
) {
  const access = useFinancialYearAccess();
  const {
    config,
    loading,
    error,
    isFieldRestricted,
    validateDate,
    getDateLimits,
  } = access;
  const fy = watch("financialYear") || "";
  const month = watch("month") || "";
  const restricted = isFieldRestricted(KEY, "voucherDate");
  const unavailable =
    !config ||
    !!error ||
    DATE_FIELDS.some((k) => isFieldRestricted(KEY, k) === null);
  const blocked = unavailable || loading || (isEditMode && !original);
  const originalFY = original?.financialYear || "";
  useEffect(() => {
    if (unavailable || loading || isEditMode) return;
    if (!fy || (restricted && fy !== config.financialYear)) {
      setValue("financialYear", config.financialYear);
      if (fy && fy !== config.financialYear) {
        setValue("month", "");
        setValue("voucherDate", "");
      }
    }
  }, [
    unavailable,
    loading,
    isEditMode,
    fy,
    restricted,
    config?.financialYear,
    setValue,
  ]);
  const years = [
    ...new Set(
      restricted
        ? [config?.financialYear, ...(isEditMode ? [originalFY] : [])]
        : [...getFinancialYears(2023), config?.financialYear, originalFY],
    ),
  ]
    .filter(Boolean)
    .sort()
    .reverse();
  const unchanged = (key, value) =>
    Boolean(isEditMode && original && value && value === original[key]);
  const validate = (key, value, values = { financialYear: fy, month }) => {
    if (blocked)
      return "Financial year configuration or original record is unavailable";
    const message = validateDate(KEY, key, value, {
      isEditMode,
      originalValue: original?.[key],
    });
    if (message) return message;
    if (!value)
      return key === "voucherDate" ? "Voucher date is required" : null;
    if (unchanged(key, value)) {
      if (
        key === "voucherDate" &&
        (values.financialYear !== originalFY ||
          values.month !== monthFromDate(value))
      )
        return "Retain the original financial year and month for this date";
      return null;
    }
    if (value > today()) return "Future dates are not allowed";
    if (key === "voucherDate") {
      const bounds = monthBounds(values.financialYear, values.month);
      if (!bounds.min || value < bounds.min || value > bounds.max)
        return "Voucher date must be within the selected financial year and month";
      if (restricted && values.financialYear !== config.financialYear)
        return "Select the active financial year";
    }
    return null;
  };
  const dateProps = (key) => {
    const value = watch(key) || "";
    const historical = unchanged(key, value);
    const limits = getDateLimits(KEY, key);
    const bounds = key === "voucherDate" ? monthBounds(fy, month) : {};
    const min = [limits.min, bounds.min].filter(Boolean).sort().at(-1);
    const max = [limits.max, bounds.max].filter(Boolean).sort()[0];
    return {
      min,
      max,
      historical,
      readonly: blocked || (key === "voucherDate" && !bounds.min),
      error: !blocked && value ? validate(key, value) : null,
    };
  };
  const validateSubmission = (data) => {
    if (blocked)
      return "Financial year configuration or original record is unavailable";
    if (!years.includes(data.financialYear))
      return "Select a permitted financial year";
    for (const key of DATE_FIELDS) {
      const message = validate(key, data[key], data);
      if (message) return `${key}: ${message}`;
    }
    return null;
  };

  // Live validation of all date fields
  const currentValues = {
    financialYear: fy,
    month: month,
    voucherDate: watch("voucherDate"),
    requisitionDate: watch("requisitionDate"),
    chequeIssueDate: watch("chequeIssueDate"),
    treasuryDate: watch("treasuryDate"),
  };

  const submissionError = validateSubmission(currentValues);

  const isSubmitDisabled = blocked || Boolean(submissionError);

  return {
    ...access,

    blocked: isSubmitDisabled,

    submissionError,

    years,

    restricted,

    fy,

    month,

    dateProps,

    validateSubmission,

    changeYear(value) {
      setValue("financialYear", value, {
        shouldDirty: true,
      });

      setValue("month", "");
      setValue("voucherDate", "");
    },

    changeMonth(value) {
      setValue("month", value, {
        shouldDirty: true,
      });

      setValue("voucherDate", "");
    },
  };
}
