import VoiceConverter from '@/components/voice-converter';

export default function Home() {
  return (
    <>
      <div className="absolute top-0 left-0 -z-10 h-full w-full bg-background bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(216,180,254,0.3),rgba(255,255,255,0))]"></div>
      <main className="flex min-h-screen w-full flex-col items-center justify-center p-4">
        <VoiceConverter />
      </main>
    </>
  );
}
