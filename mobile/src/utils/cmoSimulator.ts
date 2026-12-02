export interface SimSettingsInput {
  reinvestRate: number;
  extraCash: number;
  fixedOpex: number;
  taxRate: number;
  otherVarRate: number;
  gatewayRate?: number;
}

export interface CmoSimulationResult {
  canSimulate: boolean;
  blockReason: string | null;
  currentBase: number;
  operationalForwardBase: number;
  mechanicallyRenewableBase: number;
  currentMrr: number;
  targetMonth: number;
  projectedMRR: number;
  projectedBase: number;
  projectedMeta: number;
  projectedGoogle: number;
  projectedLTV: number;
  projectedPayback: number;
  projectedExtrapolation: number;
  m1Google: number;
  m1Ltv: number;
  m1Payback: number;
  monthlyChurn: number;
  cacMeta: number | null;
  cplGoogle: number;
  histMetaMonthlySpend: number;
  contactsPerPaidPsiMonth: number;
  arpu: number;
}

export interface CmoExecutiveSummary {
  payingBase: number;
  metaPeriodSubscribers: number;
  cacValue: number | null;
  cacIs90dFallback: boolean;
  ltvValue: number | null;
  ltvCacRatio: number | null;
  ltvCacLabel: string;
  ltvCacColor: string;
}

/**
 * Converte valores heterogêneos da API CMO (incluindo `{ value }` ou sentinelas `'MISSING_INPUT'` / `'N/A'`) em número finito.
 */
export function toFiniteCmoNumber(raw: any): number | null {
  if (raw === null || raw === undefined) return null;
  const unwrapped =
    typeof raw === 'object' && raw !== null && 'value' in raw ? raw.value : raw;
  if (
    unwrapped === null ||
    unwrapped === undefined ||
    unwrapped === '' ||
    unwrapped === 'MISSING_INPUT' ||
    unwrapped === 'INVALID_INPUT' ||
    unwrapped === 'INSUFFICIENT_DATA' ||
    unwrapped === 'N/A'
  ) {
    return null;
  }
  const n = Number(unwrapped);
  return Number.isFinite(n) ? n : null;
}

function getObservedSimValue(obj: any): number | null {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.type === 'MISSING_INPUT') return null;
  return toFiniteCmoNumber(obj.value);
}

interface PaidAcqStep {
  newPaidActive: number;
  metaCACPenalized: number;
  blendedAcquisitionCost: number;
  actualMetaSpend: number;
  paidTrialGoogleSpend: number;
  metaExtrapolationMultiple: number;
  isConverged: boolean;
}

function calculatePaidAcquisition(
  availableGrowthFund: number,
  organicTrialCost: number,
  currentCacMeta: number,
  trialGoogleCostPerPaid: number,
  effectiveHistSpend: number,
  metaScalePenalty: number,
  trialConversionRate: number
): PaidAcqStep {
  const cashAvailable = Math.max(0, availableGrowthFund - organicTrialCost);

  if (!(currentCacMeta > 0 && effectiveHistSpend > 0 && trialConversionRate > 0)) {
    return {
      newPaidActive: 0,
      metaCACPenalized: currentCacMeta,
      blendedAcquisitionCost: currentCacMeta + trialGoogleCostPerPaid,
      actualMetaSpend: 0,
      paidTrialGoogleSpend: 0,
      metaExtrapolationMultiple: 0,
      isConverged: true,
    };
  }

  let iteratedMetaCAC = currentCacMeta;
  let isConverged = true;

  for (let i = 1; i <= 50; i++) {
    const iteratedBlendedCAC = iteratedMetaCAC + trialGoogleCostPerPaid;
    const candidatePaidByCash = cashAvailable / iteratedBlendedCAC;
    const candidateMetaSpend = candidatePaidByCash * iteratedMetaCAC;
    const scaleFactor = Math.max(1, candidateMetaSpend / effectiveHistSpend);
    const newMetaCAC =
      currentCacMeta * (1 + Math.max(0, scaleFactor - 1) * metaScalePenalty);

    if (Math.abs(newMetaCAC - iteratedMetaCAC) < 0.01) {
      iteratedMetaCAC = newMetaCAC;
      break;
    }
    iteratedMetaCAC = newMetaCAC;
    if (i === 50) {
      isConverged = false;
      iteratedMetaCAC = NaN;
    }
  }

  if (Number.isNaN(iteratedMetaCAC)) {
    return {
      newPaidActive: 0,
      metaCACPenalized: currentCacMeta,
      blendedAcquisitionCost: currentCacMeta + trialGoogleCostPerPaid,
      actualMetaSpend: 0,
      paidTrialGoogleSpend: 0,
      metaExtrapolationMultiple: 0,
      isConverged: false,
    };
  }

  const blendedAcquisitionCost = iteratedMetaCAC + trialGoogleCostPerPaid;
  const newPaidActive = cashAvailable / blendedAcquisitionCost;
  const actualMetaSpend = newPaidActive * iteratedMetaCAC;
  const paidTrialGoogleSpend = newPaidActive * trialGoogleCostPerPaid;
  const metaExtrapolationMultiple =
    effectiveHistSpend > 0 ? actualMetaSpend / effectiveHistSpend : 0;

  return {
    newPaidActive,
    metaCACPenalized: iteratedMetaCAC,
    blendedAcquisitionCost,
    actualMetaSpend,
    paidTrialGoogleSpend,
    metaExtrapolationMultiple,
    isConverged: true,
  };
}

/**
 * Motor de simulação V6.1 espelhado 1:1 com a versão web (admin_cmo_metrics.js).
 */
export function runCmoGrowthSimulation(
  dashboardData: any,
  settings: SimSettingsInput,
  includeOrganic: boolean,
  selectedHorizon: number
): CmoSimulationResult | null {
  if (!dashboardData) return null;

  const sim = dashboardData.simulator || {};
  const b2b = dashboardData.platform?.b2b || {};
  const historical = dashboardData.historical || {};

  const currentBase =
    toFiniteCmoNumber(sim.currentPaidAccessBase) ??
    toFiniteCmoNumber(b2b.total_active) ??
    0;
  const operationalForwardBase =
    toFiniteCmoNumber(sim.operationalForwardBase) ??
    Math.max(0, currentBase - (toFiniteCmoNumber(sim.knownScheduledChurn) ?? 0));
  const mechanicallyRenewableBase =
    toFiniteCmoNumber(sim.mechanicallyRenewableBase) ?? operationalForwardBase;
  const manualLegacyBase = toFiniteCmoNumber(sim.manualLegacyBase) ?? 0;

  const demandEligiblePaidBase =
    toFiniteCmoNumber(sim.demandEligiblePaidBase) ?? operationalForwardBase;
  const futureDemandEligibilityRate =
    toFiniteCmoNumber(sim.futureDemandEligibilityRate) ??
    toFiniteCmoNumber(sim.demandEligibilityRate) ??
    1;

  const arpu = toFiniteCmoNumber(b2b.arpu) ?? 99;
  const contactsPerPaidPsiMonth =
    getObservedSimValue(sim.contactsPerPaidPsiMonth) ?? 3;
  const cplGoogle =
    getObservedSimValue(sim.cpl) ??
    toFiniteCmoNumber(dashboardData.ads?.google?.cpl) ??
    5.0;
  const cacMeta = getObservedSimValue(sim.cac);
  const trialConversionRate = getObservedSimValue(sim.trialConv);
  const monthlyChurn = getObservedSimValue(sim.churn);
  const histMetaMonthlySpend =
    getObservedSimValue(historical.meta?.monthly_spend_avg) ?? 0;

  let blockReason: string | null = null;
  if (monthlyChurn !== null && (monthlyChurn < 0 || monthlyChurn >= 1)) {
    blockReason = 'INVALID_INPUT';
  } else if (
    cacMeta === null ||
    trialConversionRate === null ||
    monthlyChurn === null ||
    sim.demandEligibilityRate === 'MISSING_INPUT' ||
    histMetaMonthlySpend <= 0 ||
    cacMeta <= 0
  ) {
    blockReason = cacMeta === 0 || histMetaMonthlySpend === 0 ? 'INSUFFICIENT_BASELINE' : 'MISSING_API';
  }

  const currentMrr = currentBase * arpu;

  if (blockReason !== null || cacMeta === null || trialConversionRate === null || monthlyChurn === null) {
    return {
      canSimulate: false,
      blockReason,
      currentBase,
      operationalForwardBase,
      mechanicallyRenewableBase,
      currentMrr,
      targetMonth: selectedHorizon,
      projectedMRR: currentMrr,
      projectedBase: currentBase,
      projectedMeta: 0,
      projectedGoogle: 0,
      projectedLTV: 0,
      projectedPayback: 0,
      projectedExtrapolation: 0,
      m1Google: 0,
      m1Ltv: 0,
      m1Payback: 0,
      monthlyChurn: monthlyChurn ?? 0,
      cacMeta,
      cplGoogle,
      histMetaMonthlySpend,
      contactsPerPaidPsiMonth,
      arpu,
    };
  }

  const verifiedOrganicContacts = includeOrganic
    ? (toFiniteCmoNumber(sim.organicContacts) ?? 0)
    : 0;
  const newOrganicActive = includeOrganic
    ? (toFiniteCmoNumber(sim.organicActive) ?? 0)
    : 0;

  const gatewayRate = settings.gatewayRate ?? 0.0265;
  const taxRate = settings.taxRate || 0;
  const varCostRate = settings.otherVarRate || 0;
  const fixedOPEX = settings.fixedOpex || 0;
  const metaScalePenalty = 0.2;
  const cacDegradation = 0.02;
  const cplDegradation = 0.02;

  const pastHistory: number[] = Array.isArray(historical.platform?.b2b?.past_base_history)
    ? historical.platform.b2b.past_base_history
    : [];
  const retroMonths = pastHistory.length;
  const targetMonths = 12;
  const totalPoints = retroMonths + 1 + targetMonths;

  let rollingBase = retroMonths > 0 ? Number(pastHistory[0] ?? operationalForwardBase) : operationalForwardBase;
  let rolloverCash = 0;

  interface StepSnapshot {
    base: number;
    mrr: number;
    metaSpend: number;
    googleSpend: number;
    ltv: number;
    payback: number;
    extrapolation: number;
  }
  const monthSnapshots: StepSnapshot[] = [];

  for (let step = 1; step < totalPoints; step++) {
    const isHoje = retroMonths > 0 && step === retroMonths;
    const isM1 = step === retroMonths + 1;
    const baseStart = rollingBase;

    const revenueBase = isM1 ? mechanicallyRenewableBase : baseStart;
    const startingMrr = revenueBase * arpu;
    const degradationStep = Math.max(0, step - (retroMonths + 1));

    const currentCplGoogle = cplGoogle * Math.pow(1 + cplDegradation, degradationStep);
    const currentCacMeta = cacMeta * Math.pow(1 + cacDegradation, degradationStep);

    const projectedDemandEligibleBase = isM1
      ? demandEligiblePaidBase
      : baseStart * futureDemandEligibilityRate;

    const totalContactDemand = projectedDemandEligibleBase * contactsPerPaidPsiMonth;
    const requiredGoogleContacts = Math.max(0, totalContactDemand - verifiedOrganicContacts);
    const googleMaintenanceCost = requiredGoogleContacts * currentCplGoogle;

    const taxes = startingMrr * taxRate;
    const gatewayFees = startingMrr * gatewayRate;
    const varOPEX = startingMrr * varCostRate;

    const operatingCashAvailable = Math.max(
      0,
      startingMrr - taxes - gatewayFees - varOPEX - fixedOPEX - googleMaintenanceCost
    );
    const contributionMarginPerPsi =
      baseStart > 0
        ? (startingMrr - taxes - gatewayFees - varOPEX - googleMaintenanceCost) / baseStart
        : 0;

    const currentMonthGrowthAllocation = operatingCashAvailable * (settings.reinvestRate / 100);
    const retainedOperatingCash = operatingCashAvailable - currentMonthGrowthAllocation;
    const growthFund = currentMonthGrowthAllocation + settings.extraCash + rolloverCash;

    // Motor V6.1: tráfego pago do Google Ads é exclusivo para pagantes (trials giram no orgânico)
    const trialGoogleCostPerPaid = 0;
    const organicTrialCost = 0;

    const genericChurnBase = isM1 ? mechanicallyRenewableBase : baseStart;
    const expectedGenericChurn = genericChurnBase * monthlyChurn;
    const manualLegacyRunoff = isM1 ? manualLegacyBase : 0;
    const grossReplacementNeed = expectedGenericChurn + manualLegacyRunoff;

    const replacementGap = Math.max(0, grossReplacementNeed - newOrganicActive);

    const initialAcq = calculatePaidAcquisition(
      growthFund,
      organicTrialCost,
      currentCacMeta,
      trialGoogleCostPerPaid,
      histMetaMonthlySpend,
      metaScalePenalty,
      trialConversionRate
    );
    const paidReplacementShortfall = Math.max(0, replacementGap - initialAcq.newPaidActive);

    let stabilityFundingRequired: number | null = 0;
    let finalAcq = initialAcq;

    if (paidReplacementShortfall > 0) {
      let upperBound = Math.max(1, growthFund, retainedOperatingCash);
      let lowerBound = 0;
      let expansionConverged = false;

      for (let iter = 0; iter < 50; iter++) {
        const testAcq = calculatePaidAcquisition(
          growthFund + upperBound,
          organicTrialCost,
          currentCacMeta,
          trialGoogleCostPerPaid,
          histMetaMonthlySpend,
          metaScalePenalty,
          trialConversionRate
        );
        if (!testAcq.isConverged || !Number.isFinite(testAcq.actualMetaSpend)) break;
        if (testAcq.newPaidActive >= replacementGap) {
          expansionConverged = true;
          break;
        }
        lowerBound = upperBound;
        upperBound *= 2;
      }

      if (!expansionConverged) {
        stabilityFundingRequired = null;
      } else {
        let low = lowerBound;
        let high = upperBound;
        let best: number | null = null;
        for (let iter = 0; iter < 100; iter++) {
          const mid = (low + high) / 2;
          const testAcq = calculatePaidAcquisition(
            growthFund + mid,
            organicTrialCost,
            currentCacMeta,
            trialGoogleCostPerPaid,
            histMetaMonthlySpend,
            metaScalePenalty,
            trialConversionRate
          );
          if (!testAcq.isConverged) break;
          if (testAcq.newPaidActive >= replacementGap) {
            best = mid;
            high = mid;
          } else {
            low = mid;
          }
          if (high - low < 0.01) break;
        }
        stabilityFundingRequired = best;
      }
    }

    const stabilityFundingUsed =
      stabilityFundingRequired === null
        ? 0
        : Math.min(stabilityFundingRequired, Math.max(0, retainedOperatingCash));

    if (stabilityFundingRequired !== null && stabilityFundingRequired > 0) {
      finalAcq = calculatePaidAcquisition(
        growthFund + stabilityFundingUsed,
        organicTrialCost,
        currentCacMeta,
        trialGoogleCostPerPaid,
        histMetaMonthlySpend,
        metaScalePenalty,
        trialConversionRate
      );
    }

    const finalGrowthFund = growthFund + stabilityFundingUsed;
    const actualGrowthSpend = finalAcq.actualMetaSpend + finalAcq.paidTrialGoogleSpend;
    rolloverCash = Math.max(0, finalGrowthFund - actualGrowthSpend);

    rollingBase = Math.max(0, baseStart + finalAcq.newPaidActive + newOrganicActive - grossReplacementNeed);
    const endOfMonthMRR = rollingBase * arpu;

    const ltv =
      contributionMarginPerPsi > 0 && monthlyChurn > 0
        ? contributionMarginPerPsi * (1 / monthlyChurn)
        : 0;
    const payback =
      contributionMarginPerPsi > 0
        ? finalAcq.blendedAcquisitionCost / contributionMarginPerPsi
        : 0;

    if (step > retroMonths) {
      monthSnapshots.push({
        base: rollingBase,
        mrr: endOfMonthMRR,
        metaSpend: finalAcq.actualMetaSpend,
        googleSpend: googleMaintenanceCost + finalAcq.paidTrialGoogleSpend,
        ltv,
        payback,
        extrapolation: finalAcq.metaExtrapolationMultiple,
      });
    }

    if (isHoje) {
      rollingBase = operationalForwardBase;
    }
  }

  const clampedHorizon = Math.min(Math.max(1, selectedHorizon), Math.max(1, monthSnapshots.length));
  const targetSnap = monthSnapshots[clampedHorizon - 1] || monthSnapshots[0];
  const m1Snap = monthSnapshots[0] || targetSnap;

  return {
    canSimulate: true,
    blockReason: null,
    currentBase,
    operationalForwardBase,
    mechanicallyRenewableBase,
    currentMrr,
    targetMonth: selectedHorizon,
    projectedMRR: targetSnap?.mrr ?? currentMrr,
    projectedBase: targetSnap?.base ?? currentBase,
    projectedMeta: targetSnap?.metaSpend ?? 0,
    projectedGoogle: targetSnap?.googleSpend ?? 0,
    projectedLTV: targetSnap?.ltv ?? 0,
    projectedPayback: targetSnap?.payback ?? 0,
    projectedExtrapolation: targetSnap?.extrapolation ?? 0,
    m1Google: m1Snap?.googleSpend ?? 0,
    m1Ltv: m1Snap?.ltv ?? 0,
    m1Payback: m1Snap?.payback ?? 0,
    monthlyChurn,
    cacMeta,
    cplGoogle,
    histMetaMonthlySpend,
    contactsPerPaidPsiMonth,
    arpu,
  };
}

/**
 * Calcula os 4 KPIs consistentes da seção "Decisão da Inteligência Executiva".
 */
export function computeCmoExecutiveSummary(
  dashboardData: any,
  simResult: CmoSimulationResult | null
): CmoExecutiveSummary {
  const b2b = dashboardData?.platform?.b2b || {};
  const sim = dashboardData?.simulator || {};

  const payingBase =
    toFiniteCmoNumber(b2b.total_active) ??
    toFiniteCmoNumber(sim.currentPaidAccessBase) ??
    0;
  const metaPeriodSubscribers = toFiniteCmoNumber(b2b.active) ?? 0;

  const periodCac = toFiniteCmoNumber(dashboardData?.ads?.meta?.cac);
  const simCac90d = getObservedSimValue(sim.cac);

  let cacValue: number | null = null;
  let cacIs90dFallback = false;
  if (periodCac !== null && periodCac > 0) {
    cacValue = periodCac;
  } else if (simCac90d !== null && simCac90d > 0) {
    cacValue = simCac90d;
    cacIs90dFallback = true;
  }

  const ltvValue =
    simResult && simResult.canSimulate && simResult.m1Ltv > 0
      ? simResult.m1Ltv
      : null;

  const ltvCacRatio =
    ltvValue !== null && cacValue !== null && cacValue > 0
      ? ltvValue / cacValue
      : null;

  let ltvCacLabel = 'Sem base';
  let ltvCacColor = '#64748b';
  if (ltvCacRatio !== null) {
    if (ltvCacRatio >= 3) {
      ltvCacLabel = 'Saudável (≥ 3x)';
      ltvCacColor = '#16a34a';
    } else if (ltvCacRatio >= 1) {
      ltvCacLabel = 'Atenção (1x–3x)';
      ltvCacColor = '#d97706';
    } else {
      ltvCacLabel = 'Crítico (< 1x)';
      ltvCacColor = '#dc2626';
    }
  }

  return {
    payingBase,
    metaPeriodSubscribers,
    cacValue,
    cacIs90dFallback,
    ltvValue,
    ltvCacRatio,
    ltvCacLabel,
    ltvCacColor,
  };
}
