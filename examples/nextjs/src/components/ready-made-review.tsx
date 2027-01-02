"use client";
import { FeedbackReview } from "reviewist/feedback/react";

export function ReadyMadeReview() {
  return <FeedbackReview claude="/api/feedback/claude" />;
}
