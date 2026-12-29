import type { ReactNode } from "react";
import { Feedback } from "@/components/feedback";
import { PersonSwitch } from "@/components/person-switch";
import { SiteNav } from "@/components/site-nav";
import "./globals.css";

export const metadata = { title: "Reviewist example" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Feedback>
          <SiteNav />
          <PersonSwitch />
          <main>{children}</main>
        </Feedback>
      </body>
    </html>
  );
}
