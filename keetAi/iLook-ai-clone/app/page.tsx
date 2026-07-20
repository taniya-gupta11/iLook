import Image from "next/image";
import { Apple, Monitor, ArrowRight, Download } from "lucide-react";

export default function Home() {
  return (
    <main className="min-h-screen bg-black text-white selection:bg-indigo-500/30 font-sans">
      
      {/* 1. NAVIGATION */}
      <nav className="flex justify-between items-center px-8 py-6 max-w-7xl mx-auto">
        <div className="flex items-center cursor-pointer hover:opacity-80 transition-opacity">
          {/* Main PNG Logo Replacement */}
          <Image 
            src="/ilook-Logo.png" 
            alt="iLook Logo" 
            width={120} 
            height={40} 
            className="object-contain"
            priority 
          />
        </div>

        <button className="bg-indigo-600 hover:bg-indigo-500 px-5 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-lg shadow-indigo-500/20">
          Get iLook — Free Trial
        </button>
      </nav>

      {/* 2. HERO SECTION */}
      <section className="relative pt-24 pb-20 px-6 flex flex-col items-center text-center overflow-hidden">
        {/* Background Ambient Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[600px] bg-indigo-500/10 blur-[120px] rounded-full -z-10" />

        <div className="mb-10 flex items-center gap-2 bg-zinc-900/80 border border-zinc-800 px-4 py-1.5 rounded-full backdrop-blur-sm">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
          </span>
          <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
            Live — Available for macOS
          </span>
        </div>

        <h1 className="text-5xl md:text-[88px] font-black tracking-tighter leading-[0.9] max-w-4xl italic">
          Ace every interview <br />
          <span className="text-[#C7D2FE] not-italic">completely invisible</span>
        </h1>

        <p className="mt-8 text-zinc-400 text-lg md:text-xl max-w-2xl leading-relaxed font-medium">
          iLook sits silently on your screen, listens to your interview, 
          and streams AI-powered answers in real-time — only you can see it.
        </p>

        <div className="mt-12 flex flex-col sm:flex-row gap-4">
          <button className="group relative bg-indigo-600 text-white px-10 py-4 rounded-2xl font-bold text-lg shadow-[0_0_40px_rgba(99,102,241,0.4)] hover:scale-[1.02] transition-all flex items-center gap-3">
            <Download size={20} /> Download for Mac — Free
          </button>
          <button className="bg-zinc-900/50 border border-zinc-800 hover:bg-zinc-800 text-white px-10 py-4 rounded-2xl font-bold text-lg transition-all flex items-center gap-2">
            See how it works <ArrowRight size={20} />
          </button>
        </div>

        <p className="mt-6 text-zinc-500 text-sm">
          <span className="font-bold text-zinc-300">10 minutes free</span> — no credit card needed
        </p>
      </section>

      {/* 3. PLATFORMS (BENTO GRID) */}
      <section className="py-24 px-6 max-w-6xl mx-auto w-full">
        <div className="text-center mb-16">
          <p className="text-indigo-400 font-bold tracking-widest text-[10px] uppercase mb-3">Compatibility</p>
          <h2 className="text-4xl md:text-5xl font-extrabold tracking-tight">Where iLook runs</h2>
        </div>

        <div className="grid md:grid-cols-2 gap-8">
          {/* macOS Card */}
          <div className="group relative bg-[#080808] border border-zinc-800/50 p-10 rounded-[2.5rem] flex flex-col items-center text-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)] transition-all hover:border-zinc-700">
            <div className="w-20 h-20 bg-zinc-900 rounded-3xl flex items-center justify-center mb-8 border border-zinc-800 group-hover:scale-110 transition-transform">
               <Apple size={40} className="text-white" />
            </div>
            <div className="bg-green-500/10 text-green-400 text-[10px] font-black px-3 py-1 rounded-full mb-4 uppercase tracking-tighter">
              Active Build
            </div>
            <h3 className="text-3xl font-bold mb-3">macOS</h3>
            <p className="text-zinc-500 text-sm max-w-[280px] leading-relaxed mb-10">
              Full native support for Apple Silicon (M1/M2/M3) and Intel. Requires Ventura 13.0+.
            </p>
            <button className="bg-white text-black w-full py-4 rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-zinc-200 transition-colors">
              <Download size={18} /> Get the Mac App
            </button>
          </div>

          {/* Windows Card */}
          <div className="relative bg-[#080808] border border-zinc-800/50 p-10 rounded-[2.5rem] flex flex-col items-center text-center opacity-60 grayscale-[0.5] shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)]">
            <div className="w-20 h-20 bg-zinc-900 rounded-3xl flex items-center justify-center mb-8 border border-zinc-800">
               <Monitor size={40} className="text-zinc-600" />
            </div>
            <div className="bg-zinc-800/50 text-zinc-500 text-[10px] font-black px-3 py-1 rounded-full mb-4 uppercase tracking-tighter">
              Coming Soon
            </div>
            <h3 className="text-3xl font-bold mb-3 text-zinc-400">Windows</h3>
            <p className="text-zinc-600 text-sm max-w-[280px] leading-relaxed mb-10">
              The Windows version is currently in private beta. Join the waitlist for early access.
            </p>
            <button className="bg-zinc-900 border border-zinc-800 text-zinc-400 w-full py-4 rounded-2xl font-bold flex items-center justify-center gap-2 cursor-not-allowed">
              Join Waitlist
            </button>
          </div>
        </div>
      </section>

      {/* 4. FOOTER */}
      <footer className="py-20 flex flex-col items-center">
        <div className="mb-6 opacity-60 grayscale hover:grayscale-0 transition-all">
          <Image 
            src="/ilook-Logo.png" 
            alt="iLook Logo" 
            width={80} 
            height={30} 
            className="object-contain"
          />
        </div>
        <p className="text-zinc-600 text-xs">© 2026 iLook Systems. The future of real-time interview intelligence.</p>
      </footer>
    </main>
  );
}