# Invoice Financing Business Rules

BR-01: Prevent duplicate invoice registration.

BR-02: Authenticate participants using certificate
       roles and participant identifiers.

BR-03: Only the assigned buyer can confirm or
       dispute an invoice awaiting confirmation.

BR-04: Financing requires a confirmed, unpaid
       invoice with financingStatus REQUESTED.

BR-05: Reject additional financing for invoices
       with status APPROVED, ACTIVE or SETTLED.

BR-06: Financing amount must be positive and
       cannot exceed the invoice amount.

BR-07: Only the financing bank can record
       disbursement for an approved invoice.

BR-08: Only the financing bank can settle an
       active invoice after verifying repayment.

BR-09: Preserve committed invoice update history
       for provenance and accountability.

BR-10: Read and update the same invoice ledger key
       to enable Fabric MVCC conflict detection.
