export interface ParsedTradeDoc {
  ref?: string;
  currency?: string;
  quantity?: number;
  intact_quantity?: number;
  damaged_quantity?: number;
  unit_price?: number;
  subtotal?: number;
  extra_charges: Array<{ label: string; amount: number }>;
  stated_total?: number;
  payment_terms?: string;
  container_id?: string;
}

export interface ReconciliationException {
  code: string;
  severity: "block" | "flag";
  message: string;
  amount_impact: number;
}

export interface ReconciliationResult {
  reconciled: boolean;
  discrepancy: number;
  decision: "APPROVE" | "HOLD" | "REVIEW";
  currency: string;
  invoice_total: number;
  po_total: number;
  three_way_payable_total: number;
  variances: {
    unit_price_diff: number;
    price_variance: number;
    quantity_short_or_damaged: number;
    quantity_variance: number;
    charges_variance: number;
    invoice_math_error: number;
  };
  parsed: {
    invoice: ParsedTradeDoc;
    po: ParsedTradeDoc;
    grn?: {
      ref?: string;
      intact_quantity?: number;
      damaged_quantity?: number;
      received_total?: number;
    };
  };
  exceptions: ReconciliationException[];
  explanation: string;
  confidence: number;
  checked_at: string;
}

function parseMoney(raw: string): number {
  return Number(raw.replace(/,/g, "").trim());
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function detectCurrency(text: string): string | undefined {
  // Prefer explicit ISO 4217 currency codes before falling back to symbols.
  const iso = text.match(/\b(EUR|GBP|CAD|SEK|CHF|USD|JPY|CNY|SGD|AUD)\b/i);
  if (iso) return iso[1].toUpperCase();
  if (/€/.test(text)) return "EUR";
  if (/£/.test(text)) return "GBP";
  if (/\$/.test(text)) return "USD";
  return undefined;
}

export function parseCommercialDoc(raw: string): ParsedTradeDoc {
  const doc: ParsedTradeDoc = { extra_charges: [] };

  // Try structured JSON first if caller passed JSON text.
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      if (typeof obj.ref === "string") doc.ref = obj.ref;
      if (typeof obj.invoice_number === "string") doc.ref = obj.invoice_number;
      if (typeof obj.po_number === "string") doc.ref = obj.po_number;
      if (typeof obj.currency === "string") doc.currency = obj.currency.toUpperCase();
      if (typeof obj.quantity === "number") doc.quantity = obj.quantity;
      if (typeof obj.intact_quantity === "number") doc.intact_quantity = obj.intact_quantity;
      if (typeof obj.damaged_quantity === "number") doc.damaged_quantity = obj.damaged_quantity;
      if (typeof obj.unit_price === "number") doc.unit_price = obj.unit_price;
      if (typeof obj.subtotal === "number") doc.subtotal = obj.subtotal;
      if (typeof obj.freight === "number") doc.extra_charges.push({ label: "freight", amount: obj.freight });
      if (typeof obj.tax === "number") doc.extra_charges.push({ label: "tax", amount: obj.tax });
      if (typeof obj.shipping === "number") doc.extra_charges.push({ label: "shipping", amount: obj.shipping });
      if (typeof obj.total === "number") doc.stated_total = obj.total;
      if (typeof obj.payment_terms === "string") doc.payment_terms = obj.payment_terms;
      if (typeof obj.container === "string") doc.container_id = obj.container.toUpperCase();
      return doc;
    } catch {
      // Fall through to deterministic text extraction.
    }
  }

  doc.currency = detectCurrency(raw);

  const refMatch = raw.match(/\b((?:INV|PO|GRN|BL|BILL)-[A-Z0-9-]+)\b/i);
  if (refMatch) doc.ref = refMatch[1].toUpperCase();

  const containerMatch = raw.match(/\b([A-Z]{4}\d{7})\b/);
  if (containerMatch) doc.container_id = containerMatch[1];

  const termsMatch = raw.match(/\b(Net\s*\d+|COD|LC|Letter of Credit|30% deposit[^,.;]*)/i);
  if (termsMatch) doc.payment_terms = termsMatch[1].trim();

  // Strip document/container references before matching quantities so "INV-2026-4410" is never parsed as a quantity.
  const withoutRefs = raw
    .replace(/\b(?:INV|PO|GRN|BL|BILL)-[A-Z0-9-]+\b/gi, " ")
    .replace(/\b[A-Z]{4}\d{7}\b/g, " ");

  // Quantity x description @ unit_price = subtotal
  const lineMatch =
    withoutRefs.match(
      /(?:^|[^A-Za-z0-9-])(\d[\d,]*)\s*(?:x|×|units?|pcs|pieces|sets?|mt|tons?|kg)\b[^@=\n;]{0,80}?@\s*(?:USD|EUR|GBP|CAD|CHF|[$€£])?\s*(\d[\d,]*(?:\.\d+)?)(?:\s*(?:each|per\s+\w+))?(?:\s*=\s*(?:USD|EUR|GBP|CAD|CHF|[$€£])?\s*(\d[\d,]*(?:\.\d+)?))?/i,
    ) ??
    withoutRefs.match(
      /(?:^|[^A-Za-z0-9-])(\d[\d,]*)\s+[A-Za-z][^@=\n;]{0,60}?@\s*(?:USD|EUR|GBP|CAD|CHF|[$€£])?\s*(\d[\d,]*(?:\.\d+)?)(?:\s*(?:each|per\s+\w+))?(?:\s*=\s*(?:USD|EUR|GBP|CAD|CHF|[$€£])?\s*(\d[\d,]*(?:\.\d+)?))?/i,
    );
  if (lineMatch) {
    doc.quantity = parseMoney(lineMatch[1]);
    doc.unit_price = parseMoney(lineMatch[2]);
    if (lineMatch[3]) doc.subtotal = parseMoney(lineMatch[3]);
  } else {
    const qtyOnly = withoutRefs.match(/\b(?:qty|quantity|ordered|invoiced)\s*[:=]?\s*(\d[\d,]*)\b/i);
    if (qtyOnly) doc.quantity = parseMoney(qtyOnly[1]);
    const priceOnly = withoutRefs.match(/\b(?:unit\s*price|price)\s*[:=@]?\s*(?:USD|EUR|GBP|[$€£])?\s*(\d[\d,]*(?:\.\d+)?)/i);
    if (priceOnly) doc.unit_price = parseMoney(priceOnly[1]);
  }

  // Extra charges: "+ $450.00 freight" or "freight: $450" or "tax $120"
  const chargePatterns = [
    /\+\s*(?:USD|EUR|GBP|CAD|CHF|[$€£])?\s*(\d[\d,]*(?:\.\d+)?)\s*(freight|shipping|tax|vat|duty|insurance|handling|surcharge)/gi,
    /\b(freight|shipping|tax|vat|duty|insurance|handling|surcharge)\s*(?:of|:|=)?\s*(?:USD|EUR|GBP|CAD|CHF|[$€£])?\s*(\d[\d,]*(?:\.\d+)?)/gi,
  ];
  const seenChargeLabels = new Set<string>();
  for (const m of raw.matchAll(chargePatterns[0])) {
    const label = m[2].toLowerCase();
    if (!seenChargeLabels.has(label)) {
      seenChargeLabels.add(label);
      doc.extra_charges.push({ label, amount: parseMoney(m[1]) });
    }
  }
  for (const m of raw.matchAll(chargePatterns[1])) {
    const label = m[1].toLowerCase();
    if (!seenChargeLabels.has(label)) {
      seenChargeLabels.add(label);
      doc.extra_charges.push({ label, amount: parseMoney(m[2]) });
    }
  }

  // Stated total: "= $7,700.00" (last equality) or "total $7,700.00"
  const explicitTotal = raw.match(/\b(?:grand\s*total|total(?:\s*amount)?|amount\s*due|payable)\s*(?:is|:|=)?\s*(?:USD|EUR|GBP|CAD|CHF|[$€£])?\s*(\d[\d,]*(?:\.\d+)?)/i);
  if (explicitTotal) {
    doc.stated_total = parseMoney(explicitTotal[1]);
  } else {
    const equalsMatches = [...raw.matchAll(/=\s*(?:USD|EUR|GBP|CAD|CHF|[$€£])?\s*(\d[\d,]*(?:\.\d+)?)/g)];
    if (equalsMatches.length > 0) {
      doc.stated_total = parseMoney(equalsMatches[equalsMatches.length - 1][1]);
    } else if (doc.quantity === undefined && doc.unit_price === undefined) {
      // Fallback for simple ledger strings like "Invoice $10,500" vs "Ledger $10,000"
      const plainMoney = [...raw.matchAll(/(?:USD|EUR|GBP|CAD|CHF|[$€£])\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:USD|EUR|GBP|CAD|CHF)/gi)];
      if (plainMoney.length > 0) {
        const last = plainMoney[plainMoney.length - 1];
        doc.stated_total = parseMoney(last[1] ?? last[2]);
      }
    }
  }

  return doc;
}

function parseGrnSegment(ledger: string): { ref?: string; intact_quantity?: number; damaged_quantity?: number; received_total?: number } | undefined {
  const grnIdx = ledger.search(/\b(?:GRN|goods\s*receipt|delivery\s*receipt|received|intact|damaged|short)/i);
  if (grnIdx < 0) return undefined;
  const seg = ledger.slice(grnIdx);
  const ref = seg.match(/\b(GRN-[A-Z0-9-]+)\b/i)?.[1]?.toUpperCase();

  let intact: number | undefined;
  let damaged: number | undefined;
  let totalReceived: number | undefined;

  const intactMatch = seg.match(/(\d[\d,]*)\s*(?:units?|pcs|pieces|items?|sets?)?\s*(?:received\s+)?(?:intact|accepted|good|undamaged|ok|in\s+good\s+condition)/i);
  if (intactMatch) intact = parseMoney(intactMatch[1]);

  const damagedMatch = seg.match(/(\d[\d,]*)\s*(?:units?|pcs|pieces|items?|sets?)?\s*(?:damaged|rejected|defective|broken|missing|short)/i);
  if (damagedMatch) damaged = parseMoney(damagedMatch[1]);

  const receivedMatch = seg.match(/\b(?:received|delivered)\s*[:=]?\s*(\d[\d,]*)\s*(?:units?|pcs|pieces|items?|sets?)?/i)
    ?? seg.match(/(\d[\d,]*)\s*(?:units?|pcs|pieces|items?|sets?)?\s*(?:received|delivered)\b/i);
  if (receivedMatch) totalReceived = parseMoney(receivedMatch[1]);

  if (intact === undefined && totalReceived !== undefined) {
    intact = damaged !== undefined && totalReceived >= damaged ? totalReceived - damaged : totalReceived;
  }

  if (intact === undefined && damaged === undefined && totalReceived === undefined && !ref) return undefined;
  return { ref, intact_quantity: intact, damaged_quantity: damaged, received_total: totalReceived ?? ((intact ?? 0) + (damaged ?? 0) || undefined) };
}

export function reconcileInvoiceAndLedger(invoiceRaw: string, ledgerRaw: string): ReconciliationResult {
  const checkedAt = new Date().toISOString();
  const grnSplitIdx = ledgerRaw.search(/;\s*(?:GRN|goods\s*receipt)|\bGRN-[A-Z0-9-]+/i);
  const poSegment = grnSplitIdx > 0 ? ledgerRaw.slice(0, grnSplitIdx) : ledgerRaw;

  const inv = parseCommercialDoc(invoiceRaw);
  const po = parseCommercialDoc(poSegment);
  const grn = parseGrnSegment(ledgerRaw);

  const exceptions: ReconciliationException[] = [];
  const currency = inv.currency ?? po.currency ?? "USD";

  if (inv.currency && po.currency && inv.currency !== po.currency) {
    exceptions.push({
      code: "CURRENCY_MISMATCH",
      severity: "block",
      message: `Invoice currency (${inv.currency}) does not match ledger/PO currency (${po.currency}).`,
      amount_impact: 0,
    });
  }

  if (inv.container_id && po.container_id && inv.container_id !== po.container_id) {
    exceptions.push({
      code: "CONTAINER_MISMATCH",
      severity: "block",
      message: `Invoice container ${inv.container_id} does not match ledger container ${po.container_id}.`,
      amount_impact: 0,
    });
  }

  const invCharges = round2(inv.extra_charges.reduce((s, c) => s + c.amount, 0));
  const poCharges = round2(po.extra_charges.reduce((s, c) => s + c.amount, 0));

  const invComputedSub = inv.quantity !== undefined && inv.unit_price !== undefined
    ? round2(inv.quantity * inv.unit_price)
    : inv.subtotal;
  const invComputedTotal = invComputedSub !== undefined ? round2(invComputedSub + invCharges) : inv.stated_total;
  const invoiceTotal = inv.stated_total ?? invComputedTotal ?? 0;

  let invoiceMathError = 0;
  if (inv.stated_total !== undefined && invComputedTotal !== undefined) {
    invoiceMathError = round2(inv.stated_total - invComputedTotal);
    if (Math.abs(invoiceMathError) > 0.01) {
      exceptions.push({
        code: "INVOICE_ARITHMETIC_ERROR",
        severity: "block",
        message: `Invoice stated total (${inv.stated_total.toFixed(2)}) differs from line-item sum (${invComputedTotal.toFixed(2)}) by ${invoiceMathError.toFixed(2)} ${currency}.`,
        amount_impact: invoiceMathError,
      });
    }
  }

  const poComputedSub = po.quantity !== undefined && po.unit_price !== undefined
    ? round2(po.quantity * po.unit_price)
    : po.subtotal;
  const poComputedTotal = poComputedSub !== undefined ? round2(poComputedSub + poCharges) : po.stated_total;
  const poTotal = po.stated_total ?? poComputedTotal ?? 0;

  // Deterministic 3-way reconciliation math:
  // Payable quantity = min(invoiced_qty, po_qty, intact_grn_qty)
  // Price variance   = invoiced_qty * (inv_unit_price - po_unit_price)
  // Qty variance     = (invoiced_qty - payable_qty) * po_unit_price
  // Charges variance = inv_charges - po_charges
  let unitPriceDiff = 0;
  let priceVariance = 0;
  let qtyShortOrDamaged = 0;
  let quantityVariance = 0;
  let chargesVariance = 0;
  let threeWayPayableTotal = poTotal;

  if (inv.quantity !== undefined && inv.unit_price !== undefined && po.unit_price !== undefined) {
    const agreedUnitPrice = po.unit_price;
    const agreedQty = po.quantity ?? inv.quantity;
    const receivedIntact = grn?.intact_quantity !== undefined ? grn.intact_quantity : agreedQty;
    const payableQty = Math.min(inv.quantity, agreedQty, receivedIntact);

    unitPriceDiff = round2(inv.unit_price - agreedUnitPrice);
    priceVariance = round2(inv.quantity * unitPriceDiff);
    qtyShortOrDamaged = round2(inv.quantity - payableQty);
    quantityVariance = round2(qtyShortOrDamaged * agreedUnitPrice);
    chargesVariance = round2(invCharges - poCharges);
    threeWayPayableTotal = round2(payableQty * agreedUnitPrice + poCharges);

    if (Math.abs(unitPriceDiff) > 0.0001) {
      exceptions.push({
        code: "UNIT_PRICE_VARIANCE",
        severity: "block",
        message: `Invoice unit price (${inv.unit_price.toFixed(2)}) exceeds/differs from PO unit price (${agreedUnitPrice.toFixed(2)}) by ${unitPriceDiff.toFixed(2)} across ${inv.quantity} units (${priceVariance.toFixed(2)} ${currency}).`,
        amount_impact: priceVariance,
      });
    }

    if (qtyShortOrDamaged > 0) {
      const damagedDetail = grn?.damaged_quantity ? ` (${grn.damaged_quantity} damaged)` : "";
      exceptions.push({
        code: "QUANTITY_VARIANCE_GRN",
        severity: "block",
        message: `Invoiced ${inv.quantity} units, but only ${payableQty} intact units are payable under PO/GRN${damagedDetail}: deduction of ${qtyShortOrDamaged} x ${agreedUnitPrice.toFixed(2)} = ${quantityVariance.toFixed(2)} ${currency}.`,
        amount_impact: quantityVariance,
      });
    } else if (grn?.damaged_quantity && grn.damaged_quantity > 0) {
      exceptions.push({
        code: "DAMAGED_GOODS_NOTED",
        severity: "flag",
        message: `GRN notes ${grn.damaged_quantity} damaged units.`,
        amount_impact: 0,
      });
    }

    if (Math.abs(chargesVariance) > 0.01) {
      exceptions.push({
        code: "CHARGES_VARIANCE",
        severity: "block",
        message: `Invoice auxiliary charges (${invCharges.toFixed(2)}) differ from PO charges (${poCharges.toFixed(2)}) by ${chargesVariance.toFixed(2)} ${currency}.`,
        amount_impact: chargesVariance,
      });
    }
  } else {
    // Simple 2-way total comparison fallback when line-item unit prices are not supplied.
    threeWayPayableTotal = poTotal;
    const totalDiff = round2(invoiceTotal - poTotal);
    if (Math.abs(totalDiff) > 0.01) {
      exceptions.push({
        code: "TOTAL_AMOUNT_MISMATCH",
        severity: "block",
        message: `Invoice total (${invoiceTotal.toFixed(2)} ${currency}) differs from ledger total (${poTotal.toFixed(2)} ${currency}) by ${totalDiff.toFixed(2)} ${currency}.`,
        amount_impact: totalDiff,
      });
    }
  }

  // Positive discrepancy = invoice overbills compared to verified three-way payable amount.
  const discrepancy = round2(invoiceTotal - threeWayPayableTotal);
  const hasBlock = exceptions.some((e) => e.severity === "block") || Math.abs(discrepancy) > 0.01;
  const hasFlag = exceptions.some((e) => e.severity === "flag");
  const reconciled = !hasBlock && !hasFlag && invoiceTotal > 0 && threeWayPayableTotal > 0;
  const decision: ReconciliationResult["decision"] = hasBlock ? "HOLD" : hasFlag ? "REVIEW" : reconciled ? "APPROVE" : "REVIEW";

  const invLabel = inv.ref ?? "Invoice";
  const poLabel = po.ref ?? "PO/Ledger";
  const grnLabel = grn?.ref ? ` + ${grn.ref}` : grn ? " + GRN" : "";

  const explanation = reconciled
    ? `RECONCILED (${decision}): ${invLabel} (${invoiceTotal.toFixed(2)} ${currency}) matches ${poLabel}${grnLabel} (${threeWayPayableTotal.toFixed(2)} ${currency}) with 0.00 discrepancy across quantity, unit price, and auxiliary charges.`
    : `${decision}: ${invLabel} bills ${invoiceTotal.toFixed(2)} ${currency} against verified three-way payable ${threeWayPayableTotal.toFixed(2)} ${currency} (${poLabel}${grnLabel}), leaving a total discrepancy of ${discrepancy.toFixed(2)} ${currency}. Breakdown: ${exceptions.map((e) => e.message).join(" ") || "Insufficient structured totals to approve automatically."}`;

  return {
    reconciled,
    discrepancy,
    decision,
    currency,
    invoice_total: invoiceTotal,
    po_total: poTotal,
    three_way_payable_total: threeWayPayableTotal,
    variances: {
      unit_price_diff: unitPriceDiff,
      price_variance: priceVariance,
      quantity_short_or_damaged: qtyShortOrDamaged,
      quantity_variance: quantityVariance,
      charges_variance: chargesVariance,
      invoice_math_error: invoiceMathError,
    },
    parsed: { invoice: inv, po, grn },
    exceptions,
    explanation,
    confidence: invoiceTotal > 0 && poTotal > 0 ? 0.97 : 0.65,
    checked_at: checkedAt,
  };
}

export interface ContractObligation {
  id: string;
  party: string;
  category: "payment" | "delivery" | "sla" | "compliance" | "confidentiality" | "warranty" | "reporting" | "general";
  obligation: string;
  due_date?: string;
  window?: string;
  amount?: string;
  overdue: boolean;
  clause_text: string;
}

export interface ContractAuditResult {
  verdict: "compliant" | "overdue_obligations" | "review_required" | "no_obligations_found";
  obligations: ContractObligation[];
  clauses: string[];
  overdue_count: number;
  as_of: string;
  summary: string;
  confidence: number;
  checked_at: string;
}

const MONTH_INDEX: Record<string, string> = {
  jan: "01", january: "01", feb: "02", february: "02", mar: "03", march: "03",
  apr: "04", april: "04", may: "05", jun: "06", june: "06",
  jul: "07", july: "07", aug: "08", august: "08", sep: "09", sept: "09", september: "09",
  oct: "10", october: "10", nov: "11", november: "11", dec: "12", december: "12",
};

function extractDueDate(sentence: string): string | undefined {
  const iso = sentence.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];

  const mdy = sentence.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2}),?\s+(20\d{2})\b/i);
  if (mdy) {
    const m = MONTH_INDEX[mdy[1].toLowerCase()];
    if (m) return `${mdy[3]}-${m}-${mdy[2].padStart(2, "0")}`;
  }

  const dmy = sentence.match(/\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(20\d{2})\b/i);
  if (dmy) {
    const m = MONTH_INDEX[dmy[2].toLowerCase()];
    if (m) return `${dmy[3]}-${m}-${dmy[1].padStart(2, "0")}`;
  }
  return undefined;
}

function classifyObligation(text: string): ContractObligation["category"] {
  const t = text.toLowerCase();
  if (/\b(pay|payment|invoice|fee|milestone|net\s*\d+|remit|escrow|refund)\b/.test(t)) return "payment";
  if (/\b(deliver|ship|shipment|vessel|port|milestone|goods|supply|dispatch|bill of lading)\b/.test(t)) return "delivery";
  if (/\b(uptime|availability|sla|response time|latency|99\.\d+%)\b/.test(t)) return "sla";
  if (/\b(sanction|kyc|aml|compliance|law|regulation|audit|tax|vat)\b/.test(t)) return "compliance";
  if (/\b(confidential|nda|non-disclosure|secret|proprietary)\b/.test(t)) return "confidentiality";
  if (/\b(warrant|warranty|defect|indemnif|liability)\b/.test(t)) return "warranty";
  if (/\b(report|notify|notice|certificate|attestation)\b/.test(t)) return "reporting";
  return "general";
}

function detectParty(sentence: string): string {
  const m = sentence.match(/\b(Supplier|Vendor|Seller|Buyer|Customer|Client|Contractor|Provider|Licensor|Licensee|Carrier|Operator|Company|Party\s+[AB])\b/i);
  return m ? m[1] : "Contracting Party";
}

export function auditContractObligations(contractText: string, asOfDate?: string): ContractAuditResult {
  const checkedAt = new Date().toISOString();
  const asOf = asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(asOfDate) ? asOfDate : checkedAt.slice(0, 10);

  const rawSentences = contractText
    .replace(/\r\n/g, "\n")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);

  const obligationRegex = /\b(shall|must|agrees?\s+to|will\s+(?:deliver|pay|provide|maintain|notify|submit|complete|ship|ensure|comply)|is\s+required\s+to|undertakes?\s+to|covenants?\s+to|obligated\s+to)\b/i;

  const obligations: ContractObligation[] = [];
  const clauses: string[] = [];

  for (const s of rawSentences) {
    if (!obligationRegex.test(s)) continue;
    const dueDate = extractDueDate(s);
    const windowMatch = s.match(/\b(within\s+\d+\s+(?:calendar\s+|business\s+)?(?:days?|hours?|weeks?|months?)|Net\s*\d+|quarterly|monthly|annually)\b/i);
    const amountMatch = s.match(/(?:USD|EUR|GBP|CAD|CHF|[$€£])\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:USD|EUR|GBP|million|k))?|\d[\d,]*(?:\.\d+)?\s*(?:USD|EUR|GBP|USDC|%)/i);
    const overdue = Boolean(dueDate && dueDate < asOf);

    obligations.push({
      id: `OBL-${obligations.length + 1}`,
      party: detectParty(s),
      category: classifyObligation(s),
      obligation: s.length > 260 ? `${s.slice(0, 257)}...` : s,
      due_date: dueDate,
      window: windowMatch?.[1],
      amount: amountMatch?.[0],
      overdue,
      clause_text: s,
    });
    clauses.push(s);
  }

  const overdueCount = obligations.filter((o) => o.overdue).length;
  const verdict: ContractAuditResult["verdict"] = obligations.length === 0
    ? "no_obligations_found"
    : overdueCount > 0
      ? "overdue_obligations"
      : obligations.some((o) => o.due_date || o.window)
        ? "compliant"
        : "review_required";

  const summary = obligations.length === 0
    ? "No binding contractual obligations (shall/must/agrees to) were identified in the supplied text."
    : overdueCount > 0
      ? `Identified ${obligations.length} binding obligation(s) as of ${asOf}; ${overdueCount} obligation(s) carry explicit due dates already past due (${obligations.filter((o) => o.overdue).map((o) => `${o.id}: ${o.due_date}`).join(", ")}).`
      : `Identified ${obligations.length} binding obligation(s) across ${[...new Set(obligations.map((o) => o.category))].join(", ")}; 0 explicit due dates are overdue as of ${asOf}.`;

  return {
    verdict,
    obligations,
    clauses,
    overdue_count: overdueCount,
    as_of: asOf,
    summary,
    confidence: obligations.length > 0 ? 0.94 : 0.7,
    checked_at: checkedAt,
  };
}
