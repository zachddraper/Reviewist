import { OwnReview } from "@/components/own-review";
import { requireReviewer } from "@/lib/session";

/** Way 2: a page of the app's own design, built with the code tools. */
export default async function OwnPage() {
  await requireReviewer();
  return <OwnReview />;
}
