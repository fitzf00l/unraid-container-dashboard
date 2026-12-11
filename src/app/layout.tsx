import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Unraid Container Dashboard | Live Homelab Status',
  description: 'Cyberpunk glassmorphic status dashboard and launcher for Unraid Docker containers',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#070a10] text-slate-100 antialiased selection:bg-cyan-500/30 selection:text-cyan-200">
        {/* Ambient background glow effects */}
        <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
          <div className="absolute -top-40 -left-40 w-96 h-96 bg-cyan-600/10 rounded-full blur-3xl" />
          <div className="absolute top-1/4 -right-40 w-[30rem] h-[30rem] bg-indigo-600/10 rounded-full blur-3xl" />
          <div className="absolute bottom-10 left-1/3 w-[26rem] h-[26rem] bg-emerald-600/10 rounded-full blur-3xl" />
          {/* Subtle grid pattern */}
          <div 
            className="absolute inset-0 opacity-[0.02]" 
            style={{
              backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)',
              backgroundSize: '32px 32px',
            }}
          />
        </div>

        <div className="relative z-10">
          {children}
        </div>
      </body>
    </html>
  );
}
