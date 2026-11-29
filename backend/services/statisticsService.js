/**
 * Statistics Service for A/B Testing & Experimentation
 * Implements rigorous statistical checks:
 * 1. Wilson Score Interval for Binomial Proportions (Conversion Rate & Error Rate Confidence Intervals)
 * 2. Two-Proportion Z-Test for Statistical Significance (p-value, z-score)
 * 3. Sample Ratio Mismatch (SRM) Chi-Square Test to detect assignment bias
 * 4. Sample Size Validation to guard against premature decision-making
 */

class StatisticsService {
  /**
   * Wilson Score Interval (95% confidence level, z = 1.96)
   * Superior to normal approximation (Wald interval), especially for small samples or extreme proportions.
   */
  calculateWilsonConfidenceInterval(successes, total, confidence = 0.95) {
    if (total <= 0) {
      return { lower: 0, upper: 0, marginOfError: 0 };
    }

    const z = 1.96; // 95% confidence
    const p = successes / total;
    const denominator = 1 + (z * z) / total;
    const center = (p + (z * z) / (2 * total)) / denominator;
    const stdDev = Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total);
    const halfWidth = (z * stdDev) / denominator;

    const lower = Math.max(0, center - halfWidth);
    const upper = Math.min(1, center + halfWidth);

    return {
      lower: Number(lower.toFixed(4)),
      upper: Number(upper.toFixed(4)),
      marginOfError: Number(((upper - lower) / 2).toFixed(4))
    };
  }

  /**
   * Two-Proportion Z-Test for Difference in Proportions (Conversion Rate Delta)
   * Tests H0: p_treatment = p_control vs H1: p_treatment != p_control
   */
  calculateTwoProportionZTest(successesA, totalA, successesB, totalB) {
    if (totalA < 10 || totalB < 10) {
      return {
        isSignificant: false,
        pValue: 1.0,
        zScore: 0.0,
        confidencePct: 0,
        message: 'Insufficient sample size (minimum 10 per variant required for Z-test)'
      };
    }

    const pA = successesA / totalA;
    const pB = successesB / totalB;
    const pooledP = (successesA + successesB) / (totalA + totalB);
    const standardError = Math.sqrt(pooledP * (1 - pooledP) * (1 / totalA + 1 / totalB));

    if (standardError === 0) {
      return {
        isSignificant: false,
        pValue: 1.0,
        zScore: 0.0,
        confidencePct: 0,
        message: 'Zero variance observed'
      };
    }

    const zScore = (pB - pA) / standardError;
    // Two-tailed p-value calculation via error function approximation
    const pValue = 2 * (1 - this.normalCDF(Math.abs(zScore)));
    const isSignificant = pValue < 0.05;
    const confidencePct = Math.min(99.9, Number(((1 - pValue) * 100).toFixed(1)));

    return {
      isSignificant,
      pValue: Number(pValue.toFixed(4)),
      zScore: Number(zScore.toFixed(2)),
      confidencePct,
      absoluteUpliftPct: Number(((pB - pA) * 100).toFixed(2)),
      relativeUpliftPct: pA > 0 ? Number((((pB - pA) / pA) * 100).toFixed(1)) : 0,
      message: isSignificant
        ? `Statistically significant difference detected (p = ${pValue.toFixed(4)} < 0.05, ${confidencePct}% confidence).`
        : `Difference is not statistically significant yet (p = ${pValue.toFixed(4)} >= 0.05).`
    };
  }

  /**
   * Computes an overall Experiment Health Score (0-100) from error rate, SRM, and latency delta
   */
  calculateExperimentHealthScore(classic, express, srmTest) {
    let score = 100;
    const factors = [];

    if (express.total === 0 && classic.total === 0) {
      return { score: 100, grade: 'NO_DATA', factors: ['Awaiting experiment telemetry'] };
    }

    if (express.errorRate > 0.15) {
      score -= 45;
      factors.push(`Critical Express error rate (${(express.errorRate * 100).toFixed(1)}% > 15%)`);
    } else if (express.errorRate > 0.05) {
      score -= 20;
      factors.push(`Elevated Express error rate (${(express.errorRate * 100).toFixed(1)}% > 5%)`);
    }

    if (srmTest?.srmDetected) {
      score -= 25;
      factors.push('Sample Ratio Mismatch detected (p < 0.001)');
    }

    const latencyDelta = express.avgLatencyMs - classic.avgLatencyMs;
    if (latencyDelta > 150 && express.total > 0 && classic.total > 0) {
      score -= 15;
      factors.push(`Express latency regression (+${latencyDelta}ms slower)`);
    }

    if (express.conversionRate < classic.conversionRate - 0.1 && express.total >= 10 && classic.total >= 10) {
      score -= 15;
      factors.push('Severe conversion drop in Treatment variant');
    }

    score = Math.max(0, Math.min(100, score));
    const grade = score >= 80 ? 'HEALTHY' : (score >= 55 ? 'DEGRADED' : 'CRITICAL');
    if (factors.length === 0) factors.push('All variant guardrails within healthy bounds');

    return { score, grade, factors };
  }

  /**
   * Sample Ratio Mismatch (SRM) Chi-Square Test
   * For an expected 50/50 split, tests whether observed counts deviate due to engineering bugs or tracking drops.
   */
  calculateSampleRatioMismatch(observedA, observedB, expectedRatioA = 0.5) {
    const total = observedA + observedB;
    if (total < 30) {
      return {
        srmDetected: false,
        pValue: 1.0,
        chiSquare: 0.0,
        message: 'Sample size too small (<30 total) to reliably test for SRM.'
      };
    }

    const expectedA = total * expectedRatioA;
    const expectedB = total * (1 - expectedRatioA);

    const chiSquare = Math.pow(observedA - expectedA, 2) / expectedA + Math.pow(observedB - expectedB, 2) / expectedB;
    // For 1 degree of freedom, p-value from chi-square distribution:
    const pValue = 1 - this.chiSquareCDF(chiSquare, 1);
    const srmDetected = pValue < 0.001; // Standard industry threshold for SRM (p < 0.001)

    return {
      srmDetected,
      chiSquare: Number(chiSquare.toFixed(2)),
      pValue: Number(pValue.toFixed(6)),
      message: srmDetected
        ? `CRITICAL SRM ALERT: Observed traffic ratio deviates severely from expected 50/50 (p = ${pValue.toExponential(2)} < 0.001). Check user bucketing or network filters!`
        : `Traffic ratio matches expected 50/50 allocation (p = ${pValue.toFixed(4)} >= 0.001, No SRM).`
    };
  }

  normalCDF(x) {
    // Abramowitz and Stegun approximation for standard normal cumulative distribution
    const t = 1 / (1 + 0.2316419 * Math.abs(x));
    const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
    const prob = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return x > 0 ? 1 - prob : prob;
  }

  chiSquareCDF(x, k) {
    // Chi-square CDF for 1 degree of freedom is 2 * NormalCDF(sqrt(x)) - 1
    if (k === 1) {
      if (x <= 0) return 0;
      return 2 * this.normalCDF(Math.sqrt(x)) - 1;
    }
    return 0;
  }
}

module.exports = new StatisticsService();
