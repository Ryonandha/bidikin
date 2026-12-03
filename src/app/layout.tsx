import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Atelier Booth — Client-Side Analog Photobooth",
  description:
    "Fast, tactile, zero-backend online photobooth with live film presets, auto-capture countdown, and high-resolution PNG strip export.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#F7F6F2] font-sans text-[#18181B] selection:bg-[#D94826]/15 selection:text-[#18181B]">
        {children}
      </body>
    </html>
  );
}
