import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";

import {
  getExpenditureById,
  updateExpenditure,
} from "../../../api/expenditure.api";

import { useExpenditureForm } from "../../../hooks/useExpenditureForm";
import { useExpenditureCalculations } from "../../../hooks/useExpenditureCalculations";
import { useHeadHierarchy } from "../../../hooks/useHeadHierarchy";

import ExpenditureForm from "../../../components/Expenditure/ExpenditureForm";

import {
  mapBackendToForm,
  transformDataForBackend,
} from "../../../utils/expenditureMapper";

import { prefillHierarchyOnce } from "../../../utils/expenditureHierarchyPrefill";

const EditExpenditureRecord = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const form = useExpenditureForm();
  const { watch } = form;

  const [original, setOriginal] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const hierarchy = useHeadHierarchy(watch("sector"));

  useExpenditureCalculations(form);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        setIsLoading(true);

        const res = await getExpenditureById(id);

        // Support wrapped and unwrapped API responses
        const data = res.data.data ?? res.data;

        const mapped = mapBackendToForm(data);

        if (cancelled) return;

        // Restore the selected month
        mapped.month = mapped.voucherDate?.slice(5, 7) || "";

        // Store original values separately
        setOriginal({ ...mapped });

        // Populate the form
        form.reset(mapped);

        // Populate account head hierarchy
        await prefillHierarchyOnce(data, form, hierarchy);
      } catch (error) {
        if (cancelled) return;

        console.error("Failed to load expenditure", error);

        toast.error("Failed to load expenditure");

        navigate("/generated-expenditure");
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    if (id) load();

    return () => {
      cancelled = true;
    };
  }, [id]);

  const onSubmit = async (data) => {
    try {
      const payload = transformDataForBackend(data);

      await updateExpenditure(id, payload);

      toast.success("Expenditure updated successfully");

      navigate("/generated-expenditure");
    } catch (error) {
      console.error(error);

      toast.error(
        error.response?.data?.message || "Failed to update expenditure",
      );
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />

        <p className="text-sm text-zinc-500">Loading expenditure...</p>
      </div>
    );
  }

  return (
    <ExpenditureForm
      form={form}
      mode="edit"
      original={original}
      onSubmit={onSubmit}
    />
  );
};

// Prevent previous record state from being reused
// when navigating between expenditure IDs.
const EditExpenditure = () => {
  const { id } = useParams();

  return <EditExpenditureRecord key={id} />;
};

export default EditExpenditure;
