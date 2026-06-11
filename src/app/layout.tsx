import type { Metadata } from "next";
import "./globals.css";
import { SessionProvider } from "./SessionProvider";

export const metadata: Metadata = {
  title: "BOB — Business Operating Brain",
  description: "Lenny's Drywall Service LLC · Rent A Trade",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
