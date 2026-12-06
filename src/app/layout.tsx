import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TMS Inventory",
  description: "Warehouse & inventory management for THE MAKEUP STORE.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
