
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Licence Desk",
  description: "Driving licence application management for RTO officers.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="gu">
      <body>{children}</body>
    </html>
  );
}
