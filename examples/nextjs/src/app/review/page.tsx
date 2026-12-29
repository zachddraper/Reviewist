import { ReadyMadeReview } from "@/components/ready-made-review";
import { requireReviewer } from "@/lib/session";

/** Way 1: Reviewist's review page, behind the app's own sign-in. */
export default async function ReviewPage() {
  await requireReviewer();
  return <ReadyMadeReview />;
}
