import FormWrapper from "../Forms/FormWrapper";
import BasicDetailsSection from "./BasicDetailsSection";
import HeadHierarchySection from "./HeadHierarchySection";
import AmountBreakupSection from "./AmountBreakupSection";
import DeductionsSection from "./DeductionsSection";
import DateField from "../Forms/DateField";
import InputField from "../Forms/InputField";
import SelectField from "../Forms/SelectField";
import TextAreaField from "../Forms/TextAreaField";
import toast from "react-hot-toast";
import { useExpenditureFinancialYear } from "../../hooks/useExpenditureFinancialYear";

const ExpenditureForm = ({ form, mode, onSubmit, original = null }) => {
  const { register, handleSubmit, control, watch, formState } = form;
  const fyAccess = useExpenditureFinancialYear(form, mode === "edit", original);
  const submit = async (data) => {
    const error = fyAccess.validateSubmission(data);
    if (error) {
      toast.error(error);
      return;
    }
    await onSubmit(data);
  };
  return (
    <FormWrapper
      onSubmit={handleSubmit(submit)}
      submitText={mode === "edit" ? "Update" : "Create"}
      isSubmitting={formState.isSubmitting}
      submitDisabled={fyAccess.blocked}>
      <BasicDetailsSection
        register={register}
        control={control}
        departments={form.departments ?? []}
        ddos={form.ddos ?? []}
        grants={form.grants ?? []}
        isEditMode={mode === "edit"}
        fyAccess={fyAccess}
      />
      <HeadHierarchySection
        register={register}
        control={control}
        isEditMode={mode === "edit"}
        sector={watch("sector")}
        majorHead={watch("majorHead")}
        subMajorHead={watch("subMajorHead")}
        minorHead={watch("minorHead")}
        subHead={watch("subHead")}
        subSubHead={watch("subSubHead")}
        detailHead={watch("detailHead")}
        loading={form.loading}
        majorHeads={form.majorHeads ?? []}
        subMajors={form.subMajors ?? []}
        minors={form.minors ?? []}
        subHeads={form.subHeads ?? []}
        subSubHeads={form.subSubHeads ?? []}
        detailHeads={form.detailHeads ?? []}
        subDetailHeads={form.subDetailHeads ?? []}
      />
      <AmountBreakupSection
        register={register}
        loansAdvances={watch("loansAdvances")}
      />
      <DeductionsSection register={register} />
      <TextAreaField
        label="Narration / Remarks"
        name="remarks"
        register={register}
      />
      <InputField
        label="Cheque Book No"
        name="chequeBookNo"
        register={register}
      />
      <InputField label="Cheque No" name="chequeNo" register={register} />
      <DateField
        label="Cheque Issue Date"
        name="chequeIssueDate"
        register={register}
        {...fyAccess.dateProps("chequeIssueDate")}
      />
      <SelectField
        label="Treasury Name"
        name="treasuryName"
        control={control}
        options={[
          { label: "Select Treasury", value: "" },
          { label: "01-Diphu", value: "01" },
          { label: "02-Hamren", value: "02" },
          { label: "03-Bokajan", value: "03" },
        ]}
      />
      <InputField
        label="Treasury Voucher No"
        name="treasuryVoucherNo"
        register={register}
      />
      <DateField
        label="Treasury Date"
        name="treasuryDate"
        register={register}
        {...fyAccess.dateProps("treasuryDate")}
      />
    </FormWrapper>
  );
};
export default ExpenditureForm;
