import type { Metadata } from "next";
import { Fraunces, Public_Sans, Noto_Sans_Tamil, Geist_Mono } from "next/font/google";
import "./globals.css";

// Refined civic/institutional type system:
//  - Fraunces (serif, optical): the "chosen" display voice — title, big numbers.
//  - Public Sans: a government/civic body face — neutral, legible UI text.
//  - Noto Sans Tamil: the bilingual staff subtitles (Public Sans has no Tamil).
//  - Geist Mono: TN-#### reference codes only.
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["opsz", "SOFT"],
});
const publicSans = Public_Sans({
  variable: "--font-public-sans",
  subsets: ["latin"],
});
const notoTamil = Noto_Sans_Tamil({
  variable: "--font-noto-tamil",
  subsets: ["tamil"],
});
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Namma MLA — Office dashboard",
  description: "Staff dashboard for constituency grievances (demo).",
};

// Stamp the theme before first paint so SSR-dark never flashes to light.
// Default is dark (the pitch hero); an explicit choice is persisted per browser.
const themeScript = `(function(){try{var t=localStorage.getItem('nm-theme');document.documentElement.dataset.theme=(t==='light'||t==='dark')?t:'dark';}catch(e){document.documentElement.dataset.theme='dark';}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${fraunces.variable} ${publicSans.variable} ${notoTamil.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
