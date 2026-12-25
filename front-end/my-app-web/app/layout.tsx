import type { Metadata } from "next";
import { Space_Grotesk, Patrick_Hand, Plus_Jakarta_Sans, Playfair_Display } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/providers/ToastProvider";
import { AppQueryProvider } from "@/providers/AppQueryProvider";
import { AppLanguageProvider } from "@/providers/AppLanguageProvider";
import { isAppLocale } from "@/lib/i18n";
import { THEME_COOKIE, toTheme } from "@/lib/theme";
import { cookies } from "next/headers";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700"],
});

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
});

const playfairDisplay = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "600", "700"],
});

/** Handwriting for scrapbook headings only; body text stays in Plus Jakarta Sans. */
const patrickHand = Patrick_Hand({
  variable: "--font-patrick-hand",
  subsets: ["latin", "vietnamese"],
  weight: "400",
});

export const metadata: Metadata = {
  title: "MyLog - AI Mental Wellness & Journaling",
  description: "Không gian nhật ký thông minh phong cách scrapbook hỗ trợ sức khỏe tinh thần và tự thấu cảm.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const storedLocale = cookieStore.get('mylog_locale')?.value;
  const locale = isAppLocale(storedLocale) ? storedLocale : 'vi';
  return (
    <html
      lang={locale}
      data-scroll-behavior="smooth"
      data-theme={toTheme(cookieStore.get(THEME_COOKIE)?.value)}
      className={`${spaceGrotesk.variable} ${plusJakartaSans.variable} ${playfairDisplay.variable} ${patrickHand.variable} h-full antialiased scroll-smooth`}
    >
      <head>
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200"
        />
      </head>
      <body className="min-h-full flex flex-col bg-bg-canvas text-on-surface font-sans">
        <AppLanguageProvider initialLocale={locale}>
          <AppQueryProvider>
            <ToastProvider>
              {children}
            </ToastProvider>
          </AppQueryProvider>
        </AppLanguageProvider>
      </body>
    </html>
  );
}
