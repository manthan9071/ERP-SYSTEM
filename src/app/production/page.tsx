"use client";

import React from "react";
import { CategorySummaryView } from "@/components/CategorySummaryView";

export default function ProductionSummaryPage() {
  return (
    <CategorySummaryView
      category="production"
      title="Millgin & Production Summary"
      description="Read-only MILLGIN_BILL / Production totals synced from each company's Google Sheet"
      partyLabel="Party / Unit"
      accentColor="#7C3AED"
    />
  );
}
