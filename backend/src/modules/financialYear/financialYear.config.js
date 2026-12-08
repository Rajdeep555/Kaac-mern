export const FINANCIAL_YEAR_FIELDS = {
    Challan: {
        counterfoilDate: {
            label: "Counterfoil Date",
            isRestricted: true,
        },
        challanDate: {
            label: "Challan Date",
            isRestricted: true,
        },
        treasuryChallanDate: {
            label: "Treasury Challan Date",
            isRestricted: true,
        },
    },

    StateChallan: {
        challanDate: {
            label: "Challan Date",
            isRestricted: true,
        },
        sanctionLetterDate: {
            label: "Sanction Letter Date",
            isRestricted: false,
        },
        treasuryChallanDate: {
            label: "Treasury Challan Date",
            isRestricted: true,
        },
    },

    CashReceipt: {
        date: {
            label: "Receipt Date",
            isRestricted: true,
        },
        letterDate: {
            label: "Letter Date",
            isRestricted: false,
        },
    },

    Expenditure: {
        voucherDate: {
            label: "Voucher Date",
            isRestricted: true,
        },
        requisitionDate: {
            label: "Requisition Date",
            isRestricted: false,
        },
        chequeIssueDate: {
            label: "Cheque Issue Date",
            isRestricted: true,
        },
        treasuryDate: {
            label: "Treasury Date",
            isRestricted: true,
        },
    },

    challanTwo: {
        kaacChallanDate: {
            label: "KAAC Challan Date",
            isRestricted: true,
        },
        treasuryChallanDate: {
            label: "Treasury Challan Date",
            isRestricted: true,
        },
    },
};


// Generate default rules
export const getDefaultRules = () => {
    return Object.entries(FINANCIAL_YEAR_FIELDS).flatMap(
        ([formKey, fields]) =>
            Object.entries(fields).map(
                ([fieldKey, config]) => ({
                    formKey,
                    fieldKey,
                    isRestricted: config.isRestricted,
                })
            )
    );
};


// Generate financial year date range
export const getFinancialYearRange = (financialYear) => {
    const [startYear, endYear] = financialYear
        .split("-")
        .map(Number);

    return {
        startDate: `${startYear}-04-01`,
        endDate: `${endYear}-03-31`,
    };
};