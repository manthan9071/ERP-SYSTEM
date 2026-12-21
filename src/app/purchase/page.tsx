"use client";

import React from "react";
import { CategorySummaryView } from "@/components/CategorySummaryView";

export default function PurchaseSummaryPage() {
  return (
    <CategorySummaryView
      category="purchase"
      title="Purchase Summary"
      description="Read-only yarn, raw material & trading purchases synced from Google Sheet Purchase tabs"
      partyLabel="Supplier / Vendor"
      accentColor="#D97706"
    />
  );
}
