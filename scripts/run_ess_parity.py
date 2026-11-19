import sys
import os

# Add ESS backend to sys.path
sys.path.insert(0, r'c:\ess\ess_sample_2\backend')

from app.payroll.services.payroll_calculation_service import PayrollCalculationEngine as EssEngine
from app.domain_models import PFRule, ESIRule, ProfessionalTaxSlab

# Import Trip Sheet TS Engine via node subprocess or test runner
# Let's run identical test vectors through ESS Python engine and output exact numbers as JSON

def run_ess_cases():
    results = {}
    
    # Standard Components
    # Basic = 18000 (attendance dependent, pf, esi, pt)
    # HRA = 4000 (attendance dependent, esi, pt)
    # Conv = 3000 (FIXED, esi, pt)
    components = [
        {"name": "Basic Pay", "componentType": "Earning", "monthlyAmount": 18000.0, "includeInGross": True, "attendanceDependent": True, "pfApplicable": True, "esiApplicable": True, "ptApplicable": True},
        {"name": "HRA", "componentType": "Earning", "monthlyAmount": 4000.0, "includeInGross": True, "attendanceDependent": True, "pfApplicable": False, "esiApplicable": True, "ptApplicable": True},
        {"name": "Conveyance Allowance", "componentType": "Earning", "monthlyAmount": 3000.0, "includeInGross": True, "attendanceDependent": False, "pfApplicable": False, "esiApplicable": True, "ptApplicable": True},
    ]
    
    from datetime import datetime
    pf_rule_15k = PFRule(
        policyCode="DEFAULT_PF",
        effectiveFrom=datetime(2023, 1, 1),
        pfEnabled=True,
        pfCeilingAmount=15000.0,
        employeePfPercent=12.0,
        employerPfPercent=3.67,
        employerPensionPercent=8.33,
        maxPensionAmount=1250.0,
        edliPercent=0.5,
        processingFeeEnabled=True,
        processingFeePercent=0.5,
        defaultMode="Ask During Employee Creation"
    )

    pf_rule_25k = PFRule(
        policyCode="DEFAULT_PF_25K",
        effectiveFrom=datetime(2023, 1, 1),
        pfEnabled=True,
        pfCeilingAmount=25000.0,
        employeePfPercent=12.0,
        employerPfPercent=3.67,
        employerPensionPercent=8.33,
        maxPensionAmount=1250.0,
        edliPercent=0.5,
        processingFeeEnabled=True,
        processingFeePercent=0.5,
        defaultMode="Ask During Employee Creation"
    )

    esi_rule = ESIRule(
        policyCode="DEFAULT_ESI",
        effectiveFrom=datetime(2023, 1, 1),
        esiEnabled=True,
        eligibilityGross=21000.0,
        employeePercent=0.75,
        employerPercent=3.25,
        roundOffRule="Ceil"
    )

    pt_slabs = [
        ProfessionalTaxSlab(ptStateId="KA", minGross=0.0, maxGross=15000.0, taxAmount=0.0),
        ProfessionalTaxSlab(ptStateId="KA", minGross=15001.0, maxGross=25000.0, taxAmount=150.0),
        ProfessionalTaxSlab(ptStateId="KA", minGross=25001.0, maxGross=-1.0, taxAmount=200.0)
    ]

    # --- CASE 1: Full attendance (30/30), Fresher, 15k Ceiling, PT applicable ---
    c_with_ratios = EssEngine.calculateDistributionRatios(components)
    m_gross_1 = EssEngine.calculateMonthlyGross(25000.0, 30.0, 0.0, "Nearest Rupee")
    prorated_1 = EssEngine.splitSalaryComponents(m_gross_1, c_with_ratios)
    pf_gross_1 = EssEngine.calculatePfGross(prorated_1, pf_rule_15k)
    esi_gross_1 = EssEngine.calculateEsiGross(prorated_1)
    
    emp_choice_fresher = {"wantsPf": True, "isFresher": True, "useCeiling": True, "isExistingPensionMember": False}
    pf_res_1 = EssEngine.calculatePf(pf_gross_1, pf_rule_15k, emp_choice_fresher)
    esi_res_1 = EssEngine.calculateEsi(esi_gross_1, esi_rule)
    pt_1 = EssEngine.calculateProfessionalTax(m_gross_1, pt_slabs)
    take_home_1 = EssEngine.calculateTakeHome(m_gross_1, EssEngine.calculateEmployeeDeduction(pf_res_1, esi_res_1, pt_1))
    
    results["Case 1 - Full Attendance (Fresher, Ceiling 15k)"] = {
        "monthlyGross": m_gross_1,
        "proratedComponents": {c["name"]: c["proratedAmount"] for c in prorated_1 if "proratedAmount" in c},
        "pfGross": pf_gross_1,
        "employeePf": pf_res_1["employeePf"],
        "employerPf": pf_res_1["employerPf"],
        "employerPension": pf_res_1["employerPension"],
        "pfAdminCharges": pf_res_1["pfAdminCharges"],
        "edli": pf_res_1["edli"],
        "esiGross": esi_gross_1,
        "employeeEsi": esi_res_1["employeeEsi"],
        "employerEsi": esi_res_1["employerEsi"],
        "pt": pt_1,
        "netSalary": take_home_1
    }

    # --- CASE 2: Partial attendance (25/30, 5 LOP), Existing Pension Member, Actual Gross Mode ---
    m_gross_2 = EssEngine.calculateMonthlyGross(25000.0, 30.0, 5.0, "Nearest Rupee")
    prorated_2 = EssEngine.splitSalaryComponents(m_gross_2, c_with_ratios)
    pf_gross_2 = EssEngine.calculatePfGross(prorated_2, pf_rule_15k)
    esi_gross_2 = EssEngine.calculateEsiGross(prorated_2)
    
    emp_choice_existing = {"wantsPf": True, "isFresher": False, "useCeiling": False, "isExistingPensionMember": True}
    pf_res_2 = EssEngine.calculatePf(pf_gross_2, pf_rule_15k, emp_choice_existing)
    esi_res_2 = EssEngine.calculateEsi(esi_gross_2, esi_rule)
    pt_2 = EssEngine.calculateProfessionalTax(m_gross_2, pt_slabs)
    take_home_2 = EssEngine.calculateTakeHome(m_gross_2, EssEngine.calculateEmployeeDeduction(pf_res_2, esi_res_2, pt_2))
    
    results["Case 2 - Partial Attendance (5 LOP, Existing Pension, Actual Gross)"] = {
        "monthlyGross": m_gross_2,
        "proratedComponents": {c["name"]: c["proratedAmount"] for c in prorated_2 if "proratedAmount" in c},
        "pfGross": pf_gross_2,
        "employeePf": pf_res_2["employeePf"],
        "employerPf": pf_res_2["employerPf"],
        "employerPension": pf_res_2["employerPension"],
        "pfAdminCharges": pf_res_2["pfAdminCharges"],
        "edli": pf_res_2["edli"],
        "esiGross": esi_gross_2,
        "employeeEsi": esi_res_2["employeeEsi"],
        "employerEsi": esi_res_2["employerEsi"],
        "pt": pt_2,
        "netSalary": take_home_2
    }

    # --- CASE 3: ESS 25k Ceiling Configuration Comparison ---
    pf_res_3 = EssEngine.calculatePf(18000.0, pf_rule_25k, emp_choice_fresher)
    results["Case 3 - PF Rule with 25k Ceiling (Full Attendance)"] = {
        "pfGross": 18000.0,
        "employeePf": pf_res_3["employeePf"],
        "employerPf": pf_res_3["employerPf"],
        "employerPension": pf_res_3["employerPension"],
        "pfAdminCharges": pf_res_3["pfAdminCharges"],
        "edli": pf_res_3["edli"]
    }

    import json
    print(json.dumps(results, indent=2))

if __name__ == "__main__":
    run_ess_cases()
