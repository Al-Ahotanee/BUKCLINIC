import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "sonner";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Bayero University Clinic — Patient Records & Online Consultation",
    template: "%s · Bayero University Clinic",
  },
  description:
    "Patient registration, medical records, consultation and clinic management for the Bayero University Kano Clinic — with online booking, chat and video consultation.",
  keywords: ["Bayero University Clinic", "BUK Clinic", "patient records", "online consultation", "appointment booking", "student health", "Kano", "university clinic"],
  authors: [{ name: "Bayero University Kano" }],
  icons: { icon: "/brand/buk-logo.png" },
  openGraph: {
    title: "Bayero University Clinic",
    description: "Register once, keep your health record, and see a doctor in person or online at Bayero University Kano.",
    siteName: "Bayero University Clinic",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1519" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          {children}
          <Toaster position="top-right" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
