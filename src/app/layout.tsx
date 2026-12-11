import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "AulaSeek · UNINA Monte Sant'Angelo",
  description:
    "Scopri in tempo reale che lezione c'è in un'aula di Monte Sant'Angelo, trova aule libere per studiare ed esplora la mappa interattiva degli edifici.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="it" suppressHydrationWarning>
      <body className={`${inter.variable} antialiased min-h-screen`}>{children}</body>
    </html>
  );
}
