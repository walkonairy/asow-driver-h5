import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const barlow = localFont({
  src: [
    { path: './fonts/barlow-condensed-600.woff2', weight: '600', style: 'normal' },
    { path: './fonts/barlow-condensed-700-italic.woff2', weight: '700', style: 'italic' },
  ],
  variable: '--font-barlow',
  display: 'swap',
});

const publicUrl = 'https://weiguanghuilu.online/driver';

export const metadata: Metadata = {
  metadataBase: new URL(`${publicUrl}/`),
  title: 'ASOW Driver — 真实超跑声浪',
  description: '使用真实车辆录音、GPS 车速和颗粒采样技术模拟超跑声浪。',
  icons: { icon: '/driver/favicon.svg' },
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
      <body className={barlow.variable}>{children}</body>
    </html>
  );
}
