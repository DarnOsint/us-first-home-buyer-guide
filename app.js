(function () {
  "use strict";

  const $ = (sel) => document.querySelector(sel);
  const fmt = (n) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const fmtFull = (n) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (n) => (n * 100).toFixed(2) + "%";

  // --- PMI annual rate lookup by credit score and LTV range ---
  // Rates are approximate annual percentages of the loan amount
  function getPMIRate(creditScore, ltv) {
    if (ltv <= 0.80) return 0; // No PMI at 80% LTV or less
    // PMI rate matrix (annual % of loan amount)
    if (creditScore >= 760) {
      if (ltv <= 0.85) return 0.0019;
      if (ltv <= 0.90) return 0.0028;
      if (ltv <= 0.95) return 0.0038;
      return 0.0050;
    } else if (creditScore >= 740) {
      if (ltv <= 0.85) return 0.0025;
      if (ltv <= 0.90) return 0.0035;
      if (ltv <= 0.95) return 0.0048;
      return 0.0063;
    } else if (creditScore >= 720) {
      if (ltv <= 0.85) return 0.0032;
      if (ltv <= 0.90) return 0.0046;
      if (ltv <= 0.95) return 0.0059;
      return 0.0078;
    } else if (creditScore >= 700) {
      if (ltv <= 0.85) return 0.0040;
      if (ltv <= 0.90) return 0.0056;
      if (ltv <= 0.95) return 0.0072;
      return 0.0095;
    } else if (creditScore >= 680) {
      if (ltv <= 0.85) return 0.0050;
      if (ltv <= 0.90) return 0.0072;
      if (ltv <= 0.95) return 0.0094;
      return 0.0120;
    } else if (creditScore >= 660) {
      if (ltv <= 0.85) return 0.0065;
      if (ltv <= 0.90) return 0.0093;
      if (ltv <= 0.95) return 0.0119;
      return 0.0150;
    } else if (creditScore >= 640) {
      if (ltv <= 0.85) return 0.0080;
      if (ltv <= 0.90) return 0.0110;
      if (ltv <= 0.95) return 0.0140;
      return 0.0175;
    } else {
      if (ltv <= 0.85) return 0.0095;
      if (ltv <= 0.90) return 0.0130;
      if (ltv <= 0.95) return 0.0165;
      return 0.0200;
    }
  }

  // --- FHA MIP rates ---
  function getFHAUpfrontMIP() {
    return 0.0175; // 1.75% of loan amount
  }

  function getFHAAnnualMIP(loanAmount, ltv, termYears) {
    // For loans <= $726,200 (2025 conforming), 30-year term
    if (termYears <= 15) {
      if (ltv <= 0.90) return 0.0015;
      return 0.0040;
    }
    // 30-year
    if (ltv <= 0.90) return 0.0050;
    if (ltv <= 0.95) return 0.0055;
    return 0.0055;
  }

  // --- VA Funding Fee ---
  function getVAFundingFee(downPct, firstUse) {
    // First-time use rates
    if (firstUse) {
      if (downPct >= 0.10) return 0.0125;
      if (downPct >= 0.05) return 0.0150;
      return 0.0215;
    }
    // Subsequent use
    if (downPct >= 0.10) return 0.0125;
    if (downPct >= 0.05) return 0.0150;
    return 0.0330;
  }

  // --- Monthly payment calculation (P&I) ---
  function calcPI(principal, annualRate, termYears) {
    if (annualRate === 0) return principal / (termYears * 12);
    const r = annualRate / 12;
    const n = termYears * 12;
    return principal * (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
  }

  // --- Estimated monthly property tax + homeowner's insurance ---
  function estTaxInsurance(homePrice) {
    // ~1.1% property tax + ~0.5% homeowner's insurance annually
    return (homePrice * 0.011 + homePrice * 0.005) / 12;
  }

  // --- Build loan options ---
  function buildLoanOptions(inputs) {
    const { homePrice, creditScore, isVeteran, isRural, rate, termYears } = inputs;
    const options = [];

    // --- Conventional ---
    if (creditScore >= 620) {
      const downPcts = creditScore >= 720 ? [0.03, 0.05, 0.10, 0.20] : [0.05, 0.10, 0.20];
      const bestDown = downPcts[0];
      const downAmt = Math.round(homePrice * bestDown);
      const loanAmt = homePrice - downAmt;
      const ltv = loanAmt / homePrice;
      const pmiRate = getPMIRate(creditScore, ltv);
      const monthlyPMI = (loanAmt * pmiRate) / 12;
      const pi = calcPI(loanAmt, rate, termYears);
      const ti = estTaxInsurance(homePrice);

      options.push({
        type: "Conventional",
        eligible: true,
        downPct: bestDown,
        downAmt,
        loanAmt,
        ltv,
        pi,
        monthlyPMI,
        ti,
        total: pi + monthlyPMI + ti,
        notes: [
          `Min down payment: ${pct(bestDown)} (${fmt(downAmt)})`,
          `PMI: ${pmiRate > 0 ? fmtFull(monthlyPMI) + "/mo (drops at 80% LTV)" : "None at 20% down"}`,
          `Credit score ${creditScore}+ qualifies`,
          downPcts.includes(0.03) ? "3% down available for first-time buyers" : "5% minimum down with your credit score",
        ],
      });
    } else {
      options.push({
        type: "Conventional",
        eligible: false,
        notes: ["Requires minimum 620 credit score", `Your score range: ${creditScore}`],
      });
    }

    // --- FHA ---
    if (creditScore >= 500) {
      const fhaDownPct = creditScore >= 580 ? 0.035 : 0.10;
      const downAmt = Math.round(homePrice * fhaDownPct);
      const baseLoan = homePrice - downAmt;
      const upfrontMIP = baseLoan * getFHAUpfrontMIP();
      const loanAmt = baseLoan + upfrontMIP; // UFMIP rolled into loan
      const ltv = baseLoan / homePrice;
      const annualMIP = getFHAAnnualMIP(baseLoan, ltv, termYears);
      const monthlyMIP = (baseLoan * annualMIP) / 12;
      const pi = calcPI(loanAmt, rate, termYears);
      const ti = estTaxInsurance(homePrice);

      options.push({
        type: "FHA",
        eligible: true,
        downPct: fhaDownPct,
        downAmt,
        loanAmt,
        ltv,
        pi,
        monthlyPMI: monthlyMIP,
        ti,
        total: pi + monthlyMIP + ti,
        notes: [
          `Down payment: ${pct(fhaDownPct)} (${fmt(downAmt)})`,
          `Upfront MIP: 1.75% (${fmt(Math.round(upfrontMIP))}) — financed into loan`,
          `Annual MIP: ${pct(annualMIP)} (${fmtFull(monthlyMIP)}/mo)`,
          creditScore >= 580 ? "3.5% down with 580+ credit" : "10% down required for 500–579 credit",
          "MIP required for life of loan (if <10% down)",
        ],
      });
    } else {
      options.push({
        type: "FHA",
        eligible: false,
        notes: ["Requires minimum 500 credit score", `Your score range: ${creditScore}`],
      });
    }

    // --- VA ---
    if (isVeteran && creditScore >= 580) {
      const downPct = 0;
      const downAmt = 0;
      const loanAmt = homePrice;
      const fundingFee = homePrice * getVAFundingFee(downPct, true);
      const totalLoan = loanAmt + fundingFee;
      const pi = calcPI(totalLoan, rate, termYears);
      const ti = estTaxInsurance(homePrice);

      options.push({
        type: "VA",
        eligible: true,
        downPct: 0,
        downAmt: 0,
        loanAmt: totalLoan,
        ltv: 1.0,
        pi,
        monthlyPMI: 0,
        ti,
        total: pi + ti,
        notes: [
          "No down payment required",
          "No monthly PMI",
          `VA Funding Fee: 2.15% (${fmt(Math.round(fundingFee))}) — can be financed`,
          "Must have VA eligibility (veteran, active duty, or eligible spouse)",
          "Competitive interest rates",
        ],
      });
    } else {
      options.push({
        type: "VA",
        eligible: false,
        notes: isVeteran
          ? ["Requires minimum ~580 credit score for most lenders"]
          : ["Available only to veterans, active-duty military, and eligible spouses"],
      });
    }

    // --- USDA ---
    if (isRural && creditScore >= 640) {
      const downPct = 0;
      const downAmt = 0;
      const guaranteeFee = homePrice * 0.01; // 1% upfront
      const totalLoan = homePrice + guaranteeFee;
      const annualFee = 0.0035; // 0.35% annual
      const monthlyFee = (homePrice * annualFee) / 12;
      const pi = calcPI(totalLoan, rate, termYears);
      const ti = estTaxInsurance(homePrice);

      options.push({
        type: "USDA",
        eligible: true,
        downPct: 0,
        downAmt: 0,
        loanAmt: totalLoan,
        ltv: 1.0,
        pi,
        monthlyPMI: monthlyFee,
        ti,
        total: pi + monthlyFee + ti,
        notes: [
          "No down payment required",
          `Upfront guarantee fee: 1% (${fmt(Math.round(guaranteeFee))}) — financed into loan`,
          `Annual fee: 0.35% (${fmtFull(monthlyFee)}/mo)`,
          "Property must be in USDA-eligible rural area",
          "Income limits apply (typically 115% of area median income)",
        ],
      });
    } else {
      options.push({
        type: "USDA",
        eligible: false,
        notes: !isRural
          ? ["Property must be in a USDA-eligible rural area"]
          : ["Typically requires 640+ credit score", `Your score range: ${creditScore}`],
      });
    }

    return options;
  }

  // --- Render ---
  function renderResults(inputs, options) {
    const { homePrice, monthlyIncome, monthlyDebts } = inputs;

    // DTI
    const eligibleOptions = options.filter((o) => o.eligible);
    const lowestPayment = eligibleOptions.length > 0 ? Math.min(...eligibleOptions.map((o) => o.total)) : 0;
    const frontDTI = lowestPayment / monthlyIncome;
    const backDTI = (lowestPayment + monthlyDebts) / monthlyIncome;

    const dtiEl = $("#dti-content");
    let dtiClass = "good";
    let dtiMsg = "Your DTI ratio looks great! Most lenders will be comfortable with this level.";
    if (backDTI > 0.50) {
      dtiClass = "danger";
      dtiMsg = "Your DTI ratio exceeds 50%. Most loan programs will not approve at this level. Consider a lower-priced home or paying down debts.";
    } else if (backDTI > 0.43) {
      dtiClass = "warning";
      dtiMsg = "Your DTI ratio is between 43–50%. FHA and VA loans may still approve, but conventional loans typically cap at 43–45%.";
    }

    dtiEl.innerHTML = `
      <p><strong>Front-end DTI</strong> (housing only): <strong>${(frontDTI * 100).toFixed(1)}%</strong></p>
      <p><strong>Back-end DTI</strong> (housing + debts): <strong>${(backDTI * 100).toFixed(1)}%</strong></p>
      <div class="dti-bar-wrap">
        <div class="dti-bar ${dtiClass}" style="width: ${Math.min(backDTI * 100, 100).toFixed(1)}%"></div>
      </div>
      <div class="dti-details">
        <span>0%</span>
        <span>43% (Conv. limit)</span>
        <span>50% (FHA/VA limit)</span>
      </div>
      <p style="margin-top:0.75rem;color:var(--text-secondary);font-size:0.9rem;">${dtiMsg}</p>
    `;

    // Loan cards
    const cardsEl = $("#loan-cards");
    cardsEl.innerHTML = options
      .map(
        (o) => `
      <div class="loan-card">
        <h4>${o.type} Loan <span class="badge ${o.eligible ? "eligible" : "ineligible"}">${o.eligible ? "Eligible" : "Not Eligible"}</span></h4>
        <ul>
          ${o.notes.map((n) => `<li>${n}</li>`).join("")}
          ${o.eligible ? `<li><strong>Estimated monthly payment: ${fmtFull(o.total)}</strong></li>` : ""}
        </ul>
      </div>
    `
      )
      .join("");

    // Closing costs
    const ccLow = Math.round(homePrice * 0.02);
    const ccHigh = Math.round(homePrice * 0.05);
    const ccMid = Math.round(homePrice * 0.035);
    $("#closing-costs-content").innerHTML = `
      <p style="color:var(--text-secondary);margin-bottom:0.75rem;">Closing costs typically range from 2% to 5% of the purchase price and include lender fees, title insurance, appraisal, prepaid taxes/insurance, and more.</p>
      <div class="closing-range">
        <div>
          <div class="amount">${fmt(ccLow)}</div>
          <div class="label">Low estimate (2%)</div>
        </div>
        <div>
          <div class="amount">${fmt(ccMid)}</div>
          <div class="label">Mid estimate (3.5%)</div>
        </div>
        <div>
          <div class="amount">${fmt(ccHigh)}</div>
          <div class="label">High estimate (5%)</div>
        </div>
      </div>
    `;

    // Comparison table
    const tbody = $("#comparison-body");
    const lowestTotal = eligibleOptions.length > 0 ? Math.min(...eligibleOptions.map((o) => o.total)) : Infinity;

    tbody.innerHTML = eligibleOptions
      .sort((a, b) => a.total - b.total)
      .map(
        (o) => `
      <tr class="${Math.abs(o.total - lowestTotal) < 1 ? "best-row" : ""}">
        <td>${o.type}</td>
        <td>${fmt(o.downAmt)} (${(o.downPct * 100).toFixed(1)}%)</td>
        <td>${fmt(Math.round(o.loanAmt))}</td>
        <td>${fmtFull(o.pi)}</td>
        <td>${o.monthlyPMI > 0 ? fmtFull(o.monthlyPMI) : "—"}</td>
        <td>${fmtFull(o.ti)}</td>
        <td><strong>${fmtFull(o.total)}</strong></td>
      </tr>
    `
      )
      .join("");

    if (eligibleOptions.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);">No eligible loan types based on your inputs.</td></tr>`;
    }

    $("#results").classList.remove("hidden");
    $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // --- Form submit ---
  $("#buyer-form").addEventListener("submit", function (e) {
    e.preventDefault();

    const homePrice = parseFloat($("#home-price").value) || 0;
    const annualIncome = parseFloat($("#annual-income").value) || 0;
    const monthlyDebts = parseFloat($("#monthly-debts").value) || 0;
    const creditScore = parseInt($("#credit-score").value, 10);
    const isVeteran = $("#is-veteran").checked;
    const isRural = $("#is-rural").checked;
    const rate = (parseFloat($("#interest-rate").value) || 6.75) / 100;
    const termYears = parseInt($("#loan-term").value, 10);

    if (homePrice <= 0 || annualIncome <= 0) {
      alert("Please enter a valid home price and income.");
      return;
    }

    const inputs = {
      homePrice,
      annualIncome,
      monthlyIncome: annualIncome / 12,
      monthlyDebts,
      creditScore,
      isVeteran,
      isRural,
      rate,
      termYears,
    };

    const options = buildLoanOptions(inputs);
    renderResults(inputs, options);
  });
})();
