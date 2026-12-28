// The feedback route: the Report button and the review pages talk to it. It checks who may see
// and change what on every request.
import { feedbackHandler } from "reviewist/feedback/server";
import { store } from "@/lib/reports";
import { person } from "@/lib/session";

const handler = feedbackHandler({ store, identify: person });

export const GET = handler;
export const POST = handler;
