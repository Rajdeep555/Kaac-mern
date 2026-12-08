import { useForm } from "react-hook-form";
import FormWrapper from "../../components/Forms/FormWrapper";
import Breadcrumbs from "../../components/ui/Breadcrumbs";
import InputField from "../../components/Forms/InputField";
import DateField from "../../components/Forms/DateField";
import { useNavigate, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { useFinancialYearAccess } from "../../hooks/useFinancialYearAccess";
import {
  createCashReceipt,
  getCashReceiptById,
  updateCashReceipt,
} from "../../api/cashReceipt.api.js";
import { getGeneratedCounterfoilNo } from "../../api/counterfoil.api.js";
import { showToast } from "../../utils/toast.js";

const FORM_KEY = "CashReceipt";
const DATE_FIELDS = ["date", "letterDate"];
const DEFAULT_VALUES = {
  counterfoilNo: "",
  date: "",
  receivedFrom: "",
  letterNo: "",
  letterDate: "",
  rupeesInCash: "",
  byChequeBank: "",
};

const getToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .formatToParts(new Date())
    .filter((p) => p.type !== "literal")
    .reduce((acc, p) => ({ ...acc, [p.type]: p.value }), {});

const CashReceiptForm = ({ id }) => {
  const navigate = useNavigate();
  const isEditMode = Boolean(id);
  const [isFetching, setIsFetching] = useState(isEditMode);
  const [isCounterfoilLoading, setIsCounterfoilLoading] = useState(!isEditMode);
  const [original, setOriginal] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [fetchKey, setFetchKey] = useState(0);
  const [counterfoilKey, setCounterfoilKey] = useState(0);

  const {
    config,
    loading,
    error,
    financialYear,
    startDate,
    endDate,
    refreshConfig,
    isFieldRestricted,
    getDateLimits,
    validateDate,
  } = useFinancialYearAccess();

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: DEFAULT_VALUES });

  // Always load fresh original dates for historical editing.
  useEffect(() => {
    if (!isEditMode) return;
    let cancelled = false;
    setIsFetching(true);
    setLoadError("");
    setOriginal(null);
    const load = async () => {
      try {
        const res = await getCashReceiptById(id);
        if (!res.data.success || !res.data.data)
          throw new Error("Receipt not found");
        if (cancelled) return;
        const data = res.data.data;
        const dates = {
          date: data.date?.slice(0, 10) || "",
          letterDate: data.letterDate?.slice(0, 10) || "",
        };
        setOriginal(dates);
        reset({ ...data, ...dates });
      } catch (err) {
        if (!cancelled)
          setLoadError(
            err.response?.data?.message || "Failed to load receipt data",
          );
      } finally {
        if (!cancelled) setIsFetching(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [id, isEditMode, reset, fetchKey]);

  // Generate a fresh counterfoil number on mount and after successful creation.
  useEffect(() => {
    if (isEditMode) return;
    let cancelled = false;
    setIsCounterfoilLoading(true);
    setValue("counterfoilNo", "");
    const load = async () => {
      try {
        const res = await getGeneratedCounterfoilNo();
        if (!res.data.success || !res.data.counterfoilNo)
          throw new Error("Counterfoil unavailable");
        if (!cancelled)
          setValue("counterfoilNo", res.data.counterfoilNo, {
            shouldDirty: false,
            shouldValidate: false,
          });
      } catch (err) {
        if (!cancelled) {
          setValue("counterfoilNo", "ERROR");
          showToast("Failed to generate counterfoil number", "error");
        }
      } finally {
        if (!cancelled) setIsCounterfoilLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [isEditMode, setValue, counterfoilKey]);

  const fyUnavailable =
    loading ||
    Boolean(error) ||
    !config ||
    DATE_FIELDS.some((key) => isFieldRestricted(FORM_KEY, key) === null);
  const editNotReady = isEditMode && !original;
  const unchanged = (key, value) =>
    isEditMode && original !== null && value === original[key];

  const dateError = (key, value) => {
    const message = validateDate(FORM_KEY, key, value, {
      isEditMode: isEditMode && original !== null,
      originalValue: original?.[key],
    });
    if (message) return message;
    if (!value || unchanged(key, value)) return null;
    const { year, month, day } = getToday();
    if (value > `${year}-${month}-${day}`)
      return "Future dates are not allowed";
    return null;
  };

  const dateProps = (key) => {
    const value = watch(key) || "";
    return {
      ...getDateLimits(FORM_KEY, key),
      disabled: fyUnavailable || editNotReady,
      historical: unchanged(key, value),
      error:
        (!fyUnavailable && !editNotReady ? dateError(key, value) : null) ||
        errors[key]?.message,
    };
  };

  const counterfoilNo = watch("counterfoilNo");
  const counterfoilUnavailable =
    !isEditMode &&
    (isCounterfoilLoading || !counterfoilNo || counterfoilNo === "ERROR");
  const hasInvalidDate =
    !fyUnavailable &&
    !editNotReady &&
    DATE_FIELDS.some((key) => Boolean(dateError(key, watch(key) || "")));
  const submitDisabled =
    fyUnavailable ||
    editNotReady ||
    isFetching ||
    counterfoilUnavailable ||
    hasInvalidDate;

  const onSubmit = async (data) => {
    if (fyUnavailable || editNotReady || isFetching || counterfoilUnavailable) {
      showToast(
        "Receipt or financial year configuration is not ready",
        "error",
      );
      return;
    }
    for (const key of DATE_FIELDS) {
      const message = dateError(key, data[key] || "");
      if (message) {
        showToast(
          `${key === "date" ? "Receipt Date" : "Letter Date"}: ${message}`,
          "error",
        );
        return;
      }
    }
    try {
      if (isEditMode) {
        const res = await updateCashReceipt(id, data);
        showToast("Receipt Updated Successfully!", "success");
        navigate("/generated-cash-receipt", {
          state: { receipt: res.data.data },
        });
      } else {
        await createCashReceipt(data);
        showToast("Receipt Created Successfully!", "success");
        setIsCounterfoilLoading(true);
        reset(DEFAULT_VALUES);
        setCounterfoilKey((prev) => prev + 1);
      }
    } catch (err) {
      console.error("Failed to submit receipt", err);
      showToast(
        err.response?.data?.message || "Failed to submit receipt",
        "error",
      );
    }
  };

  return (
    <div className="min-h-screen w-full px-5 py-3 pb-6">
      <div className="border-b border-zinc-400 leading-9">
        <Breadcrumbs
          items={[
            { label: "Dashboard", path: "/" },
            { label: "Cash Receipt", path: "/cash-receipt" },
            { label: isEditMode ? "Edit Cash Receipt" : "Create Cash Receipt" },
          ]}
        />
        <h1 className="font-unbounded">
          {isEditMode ? "Edit Cash Receipt" : "You Are Adding a New Record"}
        </h1>
      </div>
      <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm">
        {loading ? (
          "Loading financial year configuration..."
        ) : fyUnavailable ? (
          <div className="flex items-center justify-between gap-3 text-red-600">
            <span>
              {error ||
                "Financial year configuration is unavailable or incomplete."}
            </span>
            <button type="button" onClick={refreshConfig} className="underline">
              Retry
            </button>
          </div>
        ) : (
          <>
            <p className="font-semibold text-[#0f2744]">
              Active Financial Year: {financialYear}
            </p>
            <p className="text-zinc-600">
              Restricted dates: {startDate} to {endDate}
            </p>
            {isEditMode && (
              <p className="text-zinc-600">
                Original historical dates may remain unchanged.
              </p>
            )}
          </>
        )}
      </div>
      {isFetching ? (
        <div className="flex flex-col items-center justify-center h-64 gap-3 text-gray-500">
          <svg
            className="animate-spin"
            width="32"
            height="32"
            viewBox="0 0 24 24"
            fill="none">
            <circle cx="12" cy="12" r="10" stroke="#d1d5db" strokeWidth="3" />
            <path
              d="M12 2a10 10 0 0 1 10 10"
              stroke="#0f2744"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
          <span className="text-sm font-medium">Loading receipt data...</span>
        </div>
      ) : loadError ? (
        <div className="mt-4 text-red-600 text-sm">
          {loadError}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => setFetchKey((k) => k + 1)}>
            Retry
          </button>
        </div>
      ) : (
        <FormWrapper
          onSubmit={handleSubmit(onSubmit)}
          submitText={isEditMode ? "Update" : "Submit"}
          isSubmitting={isSubmitting}
          submitDisabled={submitDisabled}>
          <div>
            <InputField
              label="Counterfoil No."
              name="counterfoilNo"
              register={register}
              required
              readonly
              placeholder={isCounterfoilLoading ? "Generating..." : ""}
              helperText="( Auto generated by system )"
              error={errors.counterfoilNo?.message}
            />
            {!isEditMode && !isCounterfoilLoading && counterfoilUnavailable && (
              <button
                type="button"
                className="text-sm text-blue-600 underline"
                onClick={() => setCounterfoilKey((k) => k + 1)}>
                Retry counterfoil generation
              </button>
            )}
          </div>
          <DateField
            label="Date"
            name="date"
            register={register}
            validation={{ required: "Receipt date is required" }}
            {...dateProps("date")}
          />
          <InputField
            label="Received From"
            name="receivedFrom"
            register={register}
            required
            error={errors.receivedFrom?.message}
          />
          <InputField
            label="Letter No"
            name="letterNo"
            register={register}
            required
            error={errors.letterNo?.message}
          />
          <DateField
            label="Letter Date"
            name="letterDate"
            register={register}
            validation={{ required: "Letter date is required" }}
            {...dateProps("letterDate")}
          />
          <InputField
            label="Rupees In Cash"
            name="rupeesInCash"
            register={register}
            required
            error={errors.rupeesInCash?.message}
          />
          <InputField
            label="By Cheque/Bank"
            name="byChequeBank"
            register={register}
            required
            error={errors.byChequeBank?.message}
          />
        </FormWrapper>
      )}
    </div>
  );
};

// Reset form state when switching between receipt IDs or create/edit mode.
const CashReceipt = () => {
  const { id } = useParams();
  return <CashReceiptForm key={id || "create"} id={id} />;
};

export default CashReceipt;
