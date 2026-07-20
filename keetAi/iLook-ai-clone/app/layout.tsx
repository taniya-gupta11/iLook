import type { Metadata } from "next";
import { Inter } from "next/font/google"; // Swapping to Inter for that SaaS look
import "./globals.css";

// Using Inter as it matches the KeetAI branding better
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "KeetAI — Ace every interview completely invisible",
  description: "KeetAI sits silently on your screen and streams AI-powered answers in real-time.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} h-full antialiased dark`}
      style={{ colorScheme: 'dark' }} // Forces browser elements to dark mode
    >
      <body className="min-h-full bg-black font-sans text-white">
        {children}
      </body>
    </html>
  );
}