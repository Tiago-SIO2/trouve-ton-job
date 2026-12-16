import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "leaflet/dist/leaflet.css";
import "./globals.css";

const inter = localFont({
  src:"../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  variable:"--font-sans", display:"swap", weight:"400 700"
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    { media: "(prefers-color-scheme: dark)", color: "#0B1120" }
  ]
};

export const metadata: Metadata = {
  title: "TrouveTonJob — Alternance & Jobs Étudiants",
  description: "Plateforme de prospection d'opportunités et de suivi de candidatures pour alternances tech et jobs étudiants.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "TrouveTonJob"
  },
  icons: {
    icon: [
      { url: "/icon-192.png?v=4", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png?v=4", sizes: "512x512", type: "image/png" }
    ],
    apple: [
      { url: "/apple-touch-icon.png?v=4", sizes: "180x180", type: "image/png" }
    ]
  }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=4" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=4" />
        <link rel="apple-touch-icon-precomposed" href="/apple-touch-icon.png?v=4" />
        <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png?v=4" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="TrouveTonJob" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('pulsehire_theme')||'dark';var d=document.documentElement;if(t==='light'){d.classList.remove('dark');}else{d.classList.add('dark');}var c=t==='light'?'#FFFFFF':'#0B1120';var m=document.querySelectorAll('meta[name="theme-color"]');m.forEach(function(el){el.setAttribute('content',c);});}catch(e){}`
          }}
        />
      </head>
      <body className={`${inter.variable} font-sans antialiased min-h-screen bg-[#F8FAFC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 selection:bg-blue-600 selection:text-white`}>
        {children}
      </body>
    </html>
  );
}
