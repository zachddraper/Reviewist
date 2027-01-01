import { claudeConnector } from "reviewist/feedback/connector";
import { access } from "@/lib/claude-access";
import { store } from "@/lib/reports";
import { findPerson, person } from "@/lib/session";

/** Claude's way into the same reports as the feedback route, as the reviewer who allows it. */
export const connector = claudeConnector({ store, access, identify: person, person: findPerson, signIn: "/sign-in" });
