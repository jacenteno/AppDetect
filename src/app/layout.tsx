import type { Metadata, Viewport } from "next";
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
  title: "FreshScan AI — Escáner AR de Frutas y Verduras",
  description:
    "Analiza la apariencia visual de frutas y verduras en tiempo real con tu cámara y obtén la mejor opción al instante.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "FreshScan AI",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#05080b",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full dark antialiased`}
    >
      <body className="min-h-[100dvh] overflow-hidden bg-[#05080b] text-white selection:bg-emerald-400/30">
        {children}
      </body>
    </html>
  );
}
