import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { auditContractObligations, reconcileInvoiceAndLedger } from "../src/miners/reconcile.ts";

describe("countersign-reconcile: three-way invoice/PO/GRN matching", () => {
  it("computes exact $626.00 discrepancy on the Mission 16 bearings case (price + damaged GRN units)", () => {
    const res = reconcileInvoiceAndLedger(
      "INV-2026-4410: 500x SKF 6205-2RS bearings @ $14.50 = $7,250.00 + $450.00 freight = $7,700.00 USD, Net 30",
      "PO-2026-1102: 500x SKF 6205-2RS bearings @ $13.80 = $6,900.00 + $450.00 freight = $7,350.00 USD; GRN-2026-889: 480 units received intact, 20 damaged",
    );

    assert.equal(res.reconciled, false);
    assert.equal(res.decision, "HOLD");
    assert.equal(res.currency, "USD");
    assert.equal(res.invoice_total, 7700);
    assert.equal(res.po_total, 7350);
    assert.equal(res.three_way_payable_total, 7074);
    assert.equal(res.variances.price_variance, 350);
    assert.equal(res.variances.quantity_short_or_damaged, 20);
    assert.equal(res.variances.quantity_variance, 276);
    assert.equal(res.discrepancy, 626);
    assert.ok(res.exceptions.some((e) => e.code === "UNIT_PRICE_VARIANCE"));
    assert.ok(res.exceptions.some((e) => e.code === "QUANTITY_VARIANCE_GRN"));
  });

  it("approves a clean three-way match with zero discrepancy", () => {
    const res = reconcileInvoiceAndLedger(
      "INV-2026-5001: 200x industrial valves @ $25.00 = $5,000.00 + $300.00 freight = $5,300.00 EUR, Net 30",
      "PO-2026-2001: 200x industrial valves @ $25.00 = $5,000.00 + $300.00 freight = $5,300.00 EUR; GRN-2026-901: 200 units received intact, 0 damaged",
    );

    assert.equal(res.reconciled, true);
    assert.equal(res.decision, "APPROVE");
    assert.equal(res.discrepancy, 0);
    assert.equal(res.currency, "EUR");
    assert.equal(res.three_way_payable_total, 5300);
    assert.equal(res.exceptions.length, 0);
  });

  it("catches currency mismatch, container mismatch, and invoice arithmetic errors", () => {
    const res = reconcileInvoiceAndLedger(
      "INV-2026-9900 container MSCU1234567: 100x sensors @ $10.00 = $1,000.00 + $50.00 freight = $1,250.00 EUR",
      "PO-2026-9900 container EGHU9876543: 100x sensors @ $10.00 = $1,000.00 + $50.00 freight = $1,050.00 USD",
    );

    assert.equal(res.reconciled, false);
    assert.equal(res.decision, "HOLD");
    assert.equal(res.variances.invoice_math_error, 200);
    assert.ok(res.exceptions.some((e) => e.code === "CURRENCY_MISMATCH"));
    assert.ok(res.exceptions.some((e) => e.code === "CONTAINER_MISMATCH"));
    assert.ok(res.exceptions.some((e) => e.code === "INVOICE_ARITHMETIC_ERROR"));
  });

  it("accepts structured JSON documents as well as plain text", () => {
    const res = reconcileInvoiceAndLedger(
      JSON.stringify({ ref: "INV-77", currency: "USD", quantity: 10, unit_price: 100, freight: 25, total: 1025 }),
      JSON.stringify({ ref: "PO-77", currency: "USD", quantity: 10, unit_price: 100, freight: 25, total: 1025 }),
    );
    assert.equal(res.reconciled, true);
    assert.equal(res.discrepancy, 0);
  });
});

describe("countersign-reconcile: deterministic contract obligation audit", () => {
  it("extracts obligations, cites clauses, and flags overdue explicit dates", () => {
    const text = [
      "1. Supplier shall deliver 500 SKF bearings to Rotterdam by 2026-11-15.",
      "2. Buyer shall pay $7,350.00 USD within Net 30 after clean goods receipt.",
      "3. Provider must maintain 99.9% monthly API uptime and report incidents within 24 hours.",
      "4. Background: Both companies operate in Europe.",
    ].join("\n");

    const audit = auditContractObligations(text, "2026-12-19");
    assert.equal(audit.verdict, "overdue_obligations");
    assert.equal(audit.overdue_count, 1);
    assert.equal(audit.obligations.length, 3);
    assert.equal(audit.obligations[0].category, "delivery");
    assert.equal(audit.obligations[0].due_date, "2026-11-15");
    assert.equal(audit.obligations[0].overdue, true);
    assert.equal(audit.obligations[1].category, "payment");
    assert.equal(audit.obligations[1].window, "Net 30");
    assert.equal(audit.obligations[2].category, "sla");
  });

  it("returns compliant when all explicit deadlines are in the future", () => {
    const audit = auditContractObligations(
      "Vendor shall submit audited financial statements by 2027-03-31.",
      "2026-12-19",
    );
    assert.equal(audit.verdict, "compliant");
    assert.equal(audit.overdue_count, 0);
    assert.equal(audit.obligations.length, 1);
  });
});
