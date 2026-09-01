import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

const publicUrl = 'https://weiguanghuilu.online/driver';

export const metadata: Metadata = {
  metadataBase: new URL(`${publicUrl}/`),
  title: 'ASOW Driver — 真实超跑声浪',
  description: '使用真实车辆录音、GPS 车速和颗粒采样技术模拟超跑声浪。',
  icons: { icon: `${publicUrl}/favicon.svg` },
  openGraph: {
    title: 'ASOW Driver — 真实超跑声浪',
    description: '真实车辆录音随 GPS 车速、挡位和转速实时变化。',
    images: [{ url: `${publicUrl}/og.png`, width: 1200, height: 630, alt: 'ASOW Driver 合成声浪实验室' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ASOW Driver — 真实超跑声浪',
    description: '真实车辆录音随 GPS 车速、挡位和转速实时变化。',
    images: [`${publicUrl}/og.png`],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
