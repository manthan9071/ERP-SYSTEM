"use client";

import React from "react";
import { CategorySummaryView } from "@/components/CategorySummaryView";

export default function JobWorkSummaryPage() {
  return (
    <CategorySummaryView
      category="job"
      title="Job Work Summary"
      description="Read-only dyeing, printing, embroidery & coating job work totals synced from Google Sheets"
      partyLabel="Job Worker"
      accentColor="#0369A1"
    />
  );
}
