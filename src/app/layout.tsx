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
  title: "SENN Scanner - File Analysis & Security Tool",
  description: "Metadata viewer, virus scanner, and AI prompt injection detector. Upload any file for comprehensive security analysis.",
  icons: { icon: '/favicon.ico' },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <nav className="border-b border-[var(--card-border)] bg-[var(--card)]">
          <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-6">
            <span className="text-sm font-bold">
              <span className="text-[var(--accent-light)]">SENN</span> Scanner
            </span>
            <div className="flex gap-4 text-xs">
              <a href="/" className="text-gray-400 hover:text-white transition-colors">
                File Scanner
              </a>
              <a href="/youtube" className="text-gray-400 hover:text-white transition-colors">
                YouTube Frames
              </a>
            </div>
          </div>
        </nav>
        {children}
      </body>
    </html>
  );
}
