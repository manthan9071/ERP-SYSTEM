"use client";

import React from "react";
import { CategorySummaryView } from "@/components/CategorySummaryView";

export default function SalesSummaryPage() {
  return (
    <CategorySummaryView
      category="sales"
      title="Sales Summary"
      description="Read-only sales totals synced from each company's Google Sheet Sales tab"
      partyLabel="Customer / Party"
      accentColor="#0F766E"
    />
  );
}
